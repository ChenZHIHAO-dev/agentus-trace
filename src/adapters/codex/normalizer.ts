import { createHash } from "node:crypto";
import type { TraceDetailDTO, TraceKind, TraceStatus, TraceMetricsDTO, TokenUsageDTO } from "../../core/contracts.ts";

import { describeOperation } from "./activity.js";
import { TraceStatistics } from "../../core/statistics.js";
import type { EventContribution } from "../../core/statistics.js";
import type { TurnTimingDTO } from "../../core/contracts.js";
import { tokenUsage, turnTiming } from "../../core/metrics.js";

type Row = Record<string, unknown>;
interface Scope { index: number; id: string; explicit: boolean; ended: boolean; number?: number; steps?: number; inputs?: number; timing?: TurnTimingDTO; }
interface Entry { contribution?: EventContribution; detail: TraceDetailDTO; scope: Scope; forms: Set<string>; text: string; phase: string; lastLine: number; bytes: number; providerTurn?: string; toolKey?: string; itemKeys: Set<string>; itemId?: string; }
const TEXT_BYTES = 256 * 1024;
const OPAQUE_KEYS = new Set(["encrypted_content", "encryptedContent", "signature", "thought_signature", "thoughtSignature", "base64", "bytes", "blob"]);
const OPAQUE_TYPES = new Set(["encrypted_reasoning", "encrypted_content", "input_image", "output_image", "image", "input_audio", "output_audio", "audio", "video"]);
const encoder = new TextEncoder();
const decoder = new TextDecoder();
function row(value: unknown): Row { return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Row : {}; }
function str(value: unknown): string { return typeof value === "string" ? value : ""; }
function first(...values: unknown[]): string { return values.map(str).find(Boolean) ?? ""; }
function number(value: unknown): number | undefined { return typeof value === "number" && Number.isFinite(value) ? value : undefined; }
function typeName(value: unknown): string { return str(value).replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase(); }
function parse(value: unknown): unknown { if (typeof value !== "string") return value; try { return JSON.parse(value); } catch { return value; } }
function printable(value: unknown): string { if (typeof value === "string") return value; try { return JSON.stringify(value) ?? ""; } catch { return "[unreadable value]"; } }
function clip(text: string, bytes: number): { text: string; truncated: boolean } {
  if (text.length <= bytes / 3) return { text, truncated: false };
  const encoded = encoder.encode(text);
  if (encoded.length <= bytes) return { text, truncated: false };
  const marker = "\n[truncated by Agentus Trace]";
  let end = Math.max(0, bytes - encoder.encode(marker).length);
  while (end > 0 && (encoded[end]! & 0xc0) === 0x80) end--;
  return { text: decoder.decode(encoded.subarray(0, end)) + marker, truncated: true };
}
function preview(value: unknown): string { return printable(value).replace(/\s+/g, " ").slice(0, 300); }
function textContent(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value.map(part => {
    const item = row(part); const kind = typeName(item.type);
    return ["text", "input_text", "output_text", "summary_text", "reasoning_text"].includes(kind) ? str(item.text) : "";
  }).filter(Boolean).join("\n");
}
/** raw 是去除不透明负载的有界可读投影；RawRef 保留源位置，加密/二进制内容不回传。 */
function project(value: unknown): { value: unknown; truncated: boolean; omitted: boolean } {
  let budget = TEXT_BYTES; let truncated = false; let omitted = false; let nodes = 0;
  function visit(current: unknown, depth: number): unknown {
    if (++nodes > 4_000 || depth > 18 || budget <= 0) { truncated = true; return "[projection limit]"; }
    if (typeof current === "string") {
      // 某些工具结果把 JSON 再编码成字符串；只在包含 opaque 键时解析并过滤。
      if (/^\s*[\[{]/.test(current) && /"(?:encrypted_content|encryptedContent|signature|thought_signature|thoughtSignature|base64|bytes|blob)"\s*:/.test(current)) {
        try { return printable(visit(JSON.parse(current), depth + 1)); } catch { /* 普通文本仍按原样有界显示。 */ }
      }
      if (/^data:(image|audio|video)\//i.test(current)) { omitted = true; return "[opaque media omitted]"; }
      const limited = clip(current, Math.max(0, budget)); budget -= Math.min(encoder.encode(current).length, budget);
      truncated ||= limited.truncated; return limited.text;
    }
    if (current === null || typeof current === "number" || typeof current === "boolean") { budget -= 16; return current; }
    if (Array.isArray(current)) {
      const limited = current.slice(0, 256).map(item => visit(item, depth + 1));
      if (current.length > 256) { limited.push("[remaining items omitted]"); truncated = true; }
      return limited;
    }
    if (typeof current === "object") {
      const input = row(current);
      if (OPAQUE_TYPES.has(typeName(input.type))) { omitted = true; return { type: input.type, _traceNote: "Opaque payload omitted; readable projection only" }; }
      const result: Row = {}; const dropped: string[] = [];
      const entries = Object.entries(input);
      for (const [key, item] of entries.slice(0, 256)) {
        if (OPAQUE_KEYS.has(key)) { dropped.push(key); omitted = true; continue; }
        budget -= key.length;
        result[key] = visit(item, depth + 1);
      }
      if (entries.length > 256) { result._traceTruncated = true; truncated = true; }
      if (dropped.length) { result._omittedOpaqueFields = dropped; result._traceNote = "Readable projection; not the complete encrypted record"; }
      return result;
    }
    return null;
  }
  return { value: visit(value, 0), truncated, omitted };
}
function exitCode(value: unknown): number | undefined {
  const object = row(parse(value));
  const explicit = number(object.exit_code) ?? number(object.exitCode) ?? number(row(object.metadata).exit_code);
  if (explicit !== undefined) return explicit;
  const match = /(?:Process exited with code|Process exit code:|Exit code:|exit_code["']?\s*[:=])\s*(-?\d+)/i.exec(str(value));
  return match ? Number(match[1]) : undefined;
}
function outcome(value: unknown, transportDone: boolean): TraceStatus {
  const object = row(parse(value)); const state = typeName(object.status);
  const code = exitCode(value);
  if (code !== undefined) return code === 0 ? "succeeded" : "failed";
  if (object.isError === true || object.success === false || object.error != null || ["failed", "error"].includes(state)) return "failed";
  if (["cancelled", "canceled", "aborted", "interrupted"].includes(state)) return "cancelled";
  if (["running", "in_progress", "pending"].includes(state) || /^Script running with cell ID\b/m.test(str(value)) || /Process running with session ID\b/.test(str(value))) return "running";
  if (object.success === true || ["completed", "complete", "succeeded", "success"].includes(state) || /^Script completed\b/m.test(str(value))) return "succeeded";
  return transportDone ? "succeeded" : "unknown";
}
function duration(value: Row): number | undefined {
  const direct = number(value.duration_ms) ?? number(value.durationMs);
  if (direct !== undefined && direct >= 0) return direct;
  const seconds = number(value.duration_seconds) ?? number(row(value.metadata).duration_seconds);
  if (seconds !== undefined && seconds >= 0) return seconds * 1_000;
  const d = row(value.duration); const secs = number(d.secs); const nanos = number(d.nanos) ?? 0;
  return secs !== undefined && secs >= 0 ? secs * 1_000 + nanos / 1_000_000 : undefined;
}
function explicitChildIds(value: unknown): string[] {
  const p = row(parse(value));
  const child = first(p.agent_id, p.agentId, p.new_thread_id, p.new_session_id, p.receiver_thread_id, p.thread_id);
  return child ? [child] : [];
}

/** 一个实例只处理一个会话的一代来源：原始事件 -> 配对/镜像归并 -> 有界 DTO。
 * 换源由 Service 换实例；本模块不读文件，也不执行 exec 中的代码。 */
export class CodexNormalizer {
  private readonly entries: Entry[] = [];
  private readonly seenLines = new Set<number>();
  private readonly notes = new Set<string>();
  private readonly tools = new Map<string, Entry>();
  private readonly turns = new Map<string, Scope>();
  private readonly itemIds = new Map<string, Entry>();
  private current: Scope = { index: 0, id: "unscoped", explicit: false, ended: false };
  private scopeIndex = 0;
  private discardedLineFloor = 0;
  private readonly maxEvents: number;
  private readonly active = new Set<Entry>();
  private readonly dirty = new Set<Entry>();
  private totalBytes = 0;
  private contextModel = "";
  private contextCwd = "";
  private metrics: TraceMetricsDTO = {};
  private readonly statistics = new TraceStatistics();
  private turnTokens = new Map<string, TokenUsageDTO>();
  private usageRecords = new Map<string, Entry>();
  private lastUsage?: { fingerprint: string; entry: Entry; scope: Scope };
  getMetrics(): TraceMetricsDTO { return { ...structuredClone(this.metrics), statistics: this.statistics.snapshot() }; }
  constructor(private readonly sessionId: string, maxEvents = 3_000) {
    this.maxEvents = Number.isFinite(maxEvents) ? Math.min(10_000, Math.max(1, Math.trunc(maxEvents))) : 3_000;
  }

  ingest(record: unknown, line: number): void {
    try { this.ingestRecord(record, line); } finally { this.enforceBounds(); }
  }
  private ingestRecord(record: unknown, line: number): void {
    if (!Number.isSafeInteger(line) || line < 1) { this.note("Ignored an invalid source line number"); return; }
    if (line <= this.discardedLineFloor || this.seenLines.has(line)) return;
    this.seenLines.add(line);
    if (record === null || typeof record !== "object" || Array.isArray(record)) { this.note("Non-object JSON record at line " + line); return; }
    const source = row(record); const recordType = typeName(source.type) || "unknown";
    const payload = row(source.payload ?? source);
    const kind = typeName(payload.type);
    const timestamp = str(source.timestamp);
    if (str(payload.thread_id) && str(payload.thread_id) !== this.sessionId && recordType === "event_msg") {
      this.note("Foreign thread event retained without merging at line " + line);
      this.add(this.current, "system", "其他线程记录", payload, record, line, recordType, timestamp); return;
    }
    if (recordType === "token_usage_record" && str(payload.thread_id) && str(payload.thread_id) !== this.sessionId) {
      this.note("Foreign usage record ignored"); return;
    }
    const isStart = recordType === "event_msg" && ["task_started", "turn_started"].includes(kind);
    const isUser = kind === "user_message" || (kind === "message" && payload.role === "user");
    const providerTurn = str(row(payload.internal_chat_message_metadata_passthrough).turn_id);
    const scope = this.scope({ ...payload, turn_id: first(payload.turn_id, payload.turnId, providerTurn) }, line, isStart, isUser);
    if (isStart) {
      this.metrics.currentTurn = undefined;
      const entry = this.add(scope, "system", "回合开始", payload, record, line, recordType, timestamp); entry.detail.event.boundary = "start"; return;
    }
    if (recordType === "event_msg" && ["task_complete", "turn_complete", "turn_aborted", "turn_cancelled", "task_failed"].includes(kind)) {
      scope.ended = true;
      const entry = this.add(scope, "system", kind.includes("abort") || kind.includes("cancel") ? "回合已中断" : kind.includes("failed") ? "回合失败" : "回合结束", payload, record, line, recordType, timestamp);
      entry.detail.event.status = kind.includes("abort") || kind.includes("cancel") ? "cancelled" : kind.includes("failed") ? "failed" : "recorded";
      entry.detail.event.boundary = kind.includes("abort") || kind.includes("cancel") ? "cancelled" : kind.includes("failed") || payload.error ? "failed" : "complete";
      entry.detail.event.durationMs = duration(payload);
      const timing = turnTiming(scope.id, duration(payload), payload.time_to_first_token_ms, this.turnTokens.get(scope.id)?.outputTokens);
      timing.turnNumber = scope.number;
      entry.detail.event.timing = timing;
      entry.detail.event.tokens = this.turnTokens.get(scope.id);
      entry.detail.event.tokenScope = "turn";
      this.statistics.completeTurn(timing, scope.timing); scope.timing = timing;
      this.metrics.lastCompletedTurn = timing;
      return;
    }
    if (recordType === "session_meta" || recordType === "turn_context") {
      if (str(payload.cwd)) this.contextCwd = clip(str(payload.cwd), 2048).text;
      if (str(payload.model)) this.contextModel = clip(str(payload.model), 512).text;
      this.add(scope, "context", recordType === "session_meta" ? "会话信息" : "回合上下文", payload, record, line, recordType, timestamp); return;
    }
    if (recordType === "compacted" || ["context_compacted", "context_compaction", "compaction", "compacted"].includes(kind)) {
      this.add(scope, "context", "上下文压缩", payload, record, line, recordType, timestamp); return;
    }
    if (recordType === "token_usage_record" || ["token_count", "token_usage", "context_usage"].includes(kind)) {
      if (str(payload.thread_id) && str(payload.thread_id) !== this.sessionId) { this.note("Foreign usage record ignored"); return; }
      const request = recordType === "token_usage_record";
      const usage = row(payload.info ?? payload.usage ?? payload);
      const total = tokenUsage(request ? payload.thread_token_usage : usage.total_token_usage);
      const last = tokenUsage(request ? payload.usage : usage.last_token_usage);
      const turn = request ? tokenUsage(payload.turn_token_usage) : undefined;
      // 有明确请求记录时优先使用它；上下文重估快照不能覆盖真实请求累计/单次统计。
      if (total && (request || this.metrics.totalSource !== "request")) { this.metrics.total = total; this.metrics.totalSource = request ? "request" : "snapshot"; }
      if (last && (request || this.metrics.lastRequestSource !== "request")) { this.metrics.lastRequest = last; this.metrics.lastRequestSource = request ? "request" : "snapshot"; }
      if (turn) { this.metrics.currentTurn = turn; this.turnTokens.set(scope.id, turn); }
      if (!request && number(usage.model_context_window) !== undefined) this.metrics.contextWindow = number(usage.model_context_window);
      if (!request && tokenUsage(usage.last_token_usage)?.totalTokens !== undefined) this.metrics.contextTokens = tokenUsage(usage.last_token_usage)!.totalTokens;
      this.metrics.observedAt = timestamp;
      const responseId = str(payload.response_id);
      const fingerprint = createHash("sha256").update(printable(usage)).digest("hex");
      const previous = request && responseId ? this.usageRecords.get(scope.id + ":" + responseId) : this.lastUsage?.scope === scope && this.lastUsage.fingerprint === fingerprint ? this.lastUsage.entry : undefined;
      if (previous && this.active.has(previous)) {
        this.attach(previous, record, line, recordType);
        if (request) { previous.detail.event.tokens = last; this.setValue(previous, "output", usage); }
        return;
      }
      const entry = this.add(scope, "context", request ? "模型请求用量" : "用量快照", usage, record, line, recordType, timestamp);
      entry.detail.event.usage = project(usage).value as Row;
      if (request) { entry.detail.event.tokens = last; entry.detail.event.tokenScope = "request"; entry.detail.event.responseId = responseId || undefined; }
      if (request && responseId) this.usageRecords.set(scope.id + ":" + responseId, entry);
      else this.lastUsage = { fingerprint, entry, scope };
      return;
    }
    if (recordType === "event_msg" && ["item_completed", "item_started"].includes(kind)) {
      const item = row(payload.item); const itemType = typeName(item.type);
      if (this.message(scope, item, record, line, recordType + ":" + kind, timestamp, itemType)) return;
      const typedFamily: Record<string, string> = { command_execution: "exec_command", mcp_tool_call: "mcp_tool_call", file_change: "patch_apply" };
      if (typedFamily[itemType]) {
        const merged = { ...item, call_id: first(item.call_id, item.callId, item.id), type: typedFamily[itemType] + (kind === "item_completed" ? "_end" : "_begin") };
        this.toolLifecycle(scope, merged, record, line, recordType, timestamp); return;
      }
      if (this.toolResponse(scope, item, record, line, recordType, timestamp)) return;
    }
    if (this.message(scope, payload, record, line, recordType, timestamp, kind)) return;
    if (this.toolResponse(scope, payload, record, line, recordType, timestamp)) return;
    if (recordType === "event_msg" && this.toolLifecycle(scope, payload, record, line, recordType, timestamp)) return;
    const warning = recordType === "event_msg" && /warning|error/.test(kind);
    const entry = this.add(scope, warning ? "system" : "context", warning ? /error/.test(kind) ? "错误记录" : "告警" : "记录 · " + (kind || recordType), payload, record, line, recordType, timestamp);
    if (warning && str(payload.message)) entry.detail.event.preview = preview(payload.message);
  }

  snapshot(): TraceDetailDTO[] {
    return this.entries.map(({ detail }) => ({ ...detail, event: { ...detail.event, rawRefs: detail.event.rawRefs.map(ref => ({ ...ref })), ...(detail.event.childSessionIds ? { childSessionIds: [...detail.event.childSessionIds] } : {}) }, raw: [...detail.raw] }));
  }
  diagnostics(): string[] { return [...this.notes]; }
  private note(message: string): void {
    if (this.notes.size < 64) this.notes.add(message);
    else this.notes.add("Additional diagnostics omitted by the bounded retention limit");
  }
  // 普通完成镜像不能抹掉明确失败/取消，也不能把已结束调用降回运行中。
  private mergeStatus(entry: Entry, incoming: TraceStatus): void {
    const current = entry.detail.event.status;
    if ((current === "failed" || current === "cancelled") && !["failed", "cancelled"].includes(incoming)) return;
    if (current === "succeeded" && ["running", "unknown"].includes(incoming)) return;
    entry.detail.event.status = incoming;
  }
  private mergeChildren(entry: Entry, value: unknown): void {
    const ids = explicitChildIds(value);
    if (ids.length) entry.detail.event.childSessionIds = [...new Set([...(entry.detail.event.childSessionIds ?? []), ...ids])];
  }

  /** 有界保留最近事件；大详情预算耗尽时保留摘要和证据位置，绝不伪装为完整输出。 */
  private enforceBounds(): void {
    for (const entry of this.dirty) {
      if (!this.active.has(entry)) continue;
      const fact = describeOperation(entry.detail, this.contextCwd);
      if (fact && (entry.detail.input !== undefined || !entry.detail.event.operation)) entry.detail.event.operation = fact;
      else if (fact?.handle && entry.detail.event.operation) entry.detail.event.operation.handle = fact.handle;
      entry.contribution = this.statistics.updateEvent(entry.detail.event, entry.contribution);
      this.totalBytes -= entry.bytes;
      entry.bytes = encoder.encode(printable(entry.detail)).length;
      this.totalBytes += entry.bytes;
    }
    this.dirty.clear();
    while (this.entries.length > this.maxEvents) {
      const removed = this.entries.shift()!;
      this.active.delete(removed); this.totalBytes -= removed.bytes;
      for (const ref of removed.detail.event.rawRefs) this.discardedLineFloor = Math.max(this.discardedLineFloor, ref.line);
      if (removed.toolKey && this.tools.get(removed.toolKey) === removed) this.tools.delete(removed.toolKey);
      for (const key of removed.itemKeys) if (this.itemIds.get(key) === removed) this.itemIds.delete(key);
      this.note("Older events omitted by the bounded retention window");
    }
    if (this.totalBytes > 8 * 1024 * 1024) {
      for (const entry of this.entries) {
        if (this.totalBytes <= 8 * 1024 * 1024) break;
        if (entry.bytes < 2_048) continue;
        this.totalBytes -= entry.bytes;
        entry.detail.raw = [{ _traceNote: "Detail evicted by the 8 MiB memory budget; use rawRefs for source provenance" }];
        delete entry.detail.input;
        const schemaOmitted = entry.detail.metadata?.schema !== undefined || entry.detail.metadata?.schemaOmitted === true;
        const usageOmitted = entry.detail.event.usage !== undefined || entry.detail.metadata?.usageOmitted === true;
        delete entry.detail.event.usage;
        delete entry.detail.event.operation;
        entry.detail.metadata = { _traceNote: "Metadata omitted by the shared detail memory budget", ...(schemaOmitted ? { schemaOmitted: true } : {}), ...(usageOmitted ? { usageOmitted: true } : {}) };
        entry.detail.output = entry.detail.event.preview + "\n[detail omitted by memory budget]";
        entry.detail.event.truncated = true;
        entry.bytes = encoder.encode(printable(entry.detail)).length;
        this.totalBytes += entry.bytes;
      }
      this.note("Some older details omitted by the 8 MiB memory budget");
    }
    while (this.seenLines.size > Math.max(128, this.maxEvents * 4)) this.seenLines.delete(this.seenLines.values().next().value!);
    while (this.turns.size > this.maxEvents) this.turns.delete(this.turns.keys().next().value!);
    if (this.lastUsage && !this.active.has(this.lastUsage.entry)) this.lastUsage = undefined;
    while (this.turnTokens.size > this.maxEvents) this.turnTokens.delete(this.turnTokens.keys().next().value!);
    for (const [id, entry] of this.usageRecords) if (!this.active.has(entry)) this.usageRecords.delete(id);
  }
  // 工具键包含回合 scope，避免不同回合复用 callId 时串结果。
  // 迟到且带 turnId 的记录可回到旧 scope；补齐回合 ID 时不重建已有事件 ID。
  private scope(payload: Row, line: number, start: boolean, user: boolean): Scope {
    const id = first(payload.turn_id, payload.turnId);
    if (id && this.turns.has(id)) { const known = this.turns.get(id)!; if (start) this.current = known; return known; }
    if (start || id) {
      if (!this.current.explicit && !this.current.ended) {
        this.current.id = id || "turn:" + line; this.current.explicit = Boolean(id);
        for (const entry of this.entries) if (entry.scope === this.current) entry.detail.event.turnId = this.current.id;
      } else this.current = { index: ++this.scopeIndex, id: id || "turn:" + line, explicit: Boolean(id), ended: false };
      if (!this.current.number) this.current.number = this.statistics.registerTurn();
      // 编号在完整来源遍历时固定；分页、筛选与折叠均不重新编号。
      for (const entry of this.entries) if (entry.scope === this.current) entry.detail.event.turnNumber = this.current.number;
      if (id) this.turns.set(id, this.current);
    } else if (user && this.current.ended) this.current = { index: ++this.scopeIndex, id: "turn:" + line, explicit: false, ended: false };
    return this.current;
  }
  private add(scope: Scope, kind: TraceKind, title: string, value: unknown, record: unknown, line: number, recordType: string, timestamp: string): Entry {
    const projected = project(value);
    const entry: Entry = {
      detail: { event: { id: this.sessionId + ":line:" + line, sessionId: this.sessionId, sequence: line, turnId: scope.id, turnNumber: scope.number, kind, title, preview: preview(projected.value), timestamp, status: "recorded", actor: kind === "user" ? "user" : this.sessionId, rawRefs: [] }, raw: [] },
      scope, forms: new Set(), text: "", phase: "", lastLine: line, bytes: 0, itemKeys: new Set(),
    };
    if (kind === "user") entry.detail.event.inputNumber = scope.inputs = (scope.inputs ?? 0) + 1;
    entry.detail.output = projected.value;
    if (this.contextModel) entry.detail.event.model = this.contextModel;
    entry.detail.event.truncated = projected.truncated || undefined;
    this.entries.push(entry); this.active.add(entry); this.dirty.add(entry); this.attach(entry, record, line, recordType);
    return entry;
  }
  // 多条协议镜像可归并成一条展示事件，但仍逐条保留来源引用供核对。
  private attach(entry: Entry, record: unknown, line: number, recordType: string): void {
    const projected = project(record);
    if (!entry.detail.event.rawRefs.some(ref => ref.line === line)) {
      if (entry.detail.event.rawRefs.length < 128) entry.detail.event.rawRefs.push({ line, recordType });
      else entry.detail.event.truncated = true;
      if (entry.detail.raw.length < 32) entry.detail.raw.push(projected.value);
      else entry.detail.event.truncated = true;
    }
    entry.detail.event.truncated ||= projected.truncated || undefined;
    if (projected.omitted) this.note("Encrypted or opaque payloads omitted: raw contains a bounded readable projection, not the complete source record");
    this.recordMetadata(entry, record, recordType);
    const recordedAt = str(row(record).timestamp); if (recordedAt) entry.detail.event.lastRecordedAt = recordedAt;
    entry.lastLine = Math.max(entry.lastLine, line); this.dirty.add(entry);
  }
  /** 展示层只接收已记录的结构信息；不补造工具schema或模型请求。 */
  private recordMetadata(entry: Entry, record: unknown, recordType: string): void {
    const source = row(record); const payload = row(source.payload ?? source);
    const item = Object.keys(row(payload.item)).length ? row(payload.item) : payload;
    const subtype = typeName(item.type);
    const sourceType = recordType + (subtype ? ":" + subtype : "");
    entry.detail.event.sourceTypes = [...new Set([...(entry.detail.event.sourceTypes ?? []), sourceType])].slice(0, 16);
    const channel = first(item.channel, item.phase, payload.channel, payload.phase);
    if (channel) entry.detail.event.channel = clip(channel, 512).text;
    const metadata = entry.detail.metadata ??= {};
    for (const key of ["role", "phase", "channel", "id", "item_id", "namespace"]) {
      if (typeof item[key] === "string") metadata[key] = clip(item[key] as string, 512).text;
    }
    if (typeof item.arguments === "string") metadata.argumentEncoding = "json-string";
    else if (typeName(item.type) === "custom_tool_call") metadata.argumentEncoding = "custom-input";
    const schema = item.tool_schema ?? item.schema ?? row(item.invocation).schema;
    if (schema !== undefined) metadata.schema = project(schema).value;
    if (!Object.keys(metadata).length) delete entry.detail.metadata;
  }
  private setValue(entry: Entry, field: "input" | "output", value: unknown): void {
    const projected = project(value); entry.detail[field] = projected.value; this.dirty.add(entry);
    if (field === "output" && entry.detail.event.kind === "tool") entry.detail.event.resultPreview = preview(projected.value);
    entry.detail.event.truncated ||= projected.truncated || undefined;
    if (projected.omitted) this.note("Encrypted or opaque payloads omitted: raw contains a bounded readable projection, not the complete source record");
  }
  private message(scope: Scope, payload: Row, source: unknown, line: number, form: string, timestamp: string, kind: string): boolean {
    let role: TraceKind | undefined; let content = "";
    if (["user_message", "agent_message", "assistant_message", "message"].includes(kind)) {
      role = kind === "user_message" || payload.role === "user" ? "user" : kind === "agent_message" || kind === "assistant_message" || payload.role === "assistant" ? "assistant" : payload.role === "system" ? "system" : payload.role === "developer" ? "context" : undefined;
      content = first(payload.message, payload.text) || textContent(payload.content);
    } else if (["reasoning", "agent_reasoning", "reasoning_summary"].includes(kind)) {
      role = "reasoning"; content = first(payload.text, payload.message) || (Array.isArray(payload.summary_text) ? payload.summary_text.filter(x => typeof x === "string").join("\n") : str(payload.summary_text)) || textContent(payload.summary) || textContent(payload.content);
    }
    if (!role) return false;
    const title = role === "user" ? "用户提问" : role === "reasoning" ? "公开推理摘要" : role === "system" ? "系统消息" : role === "context" ? "开发者消息" : "Agent 回复";
    const providerTurn = str(row(row(row(source).payload).internal_chat_message_metadata_passthrough).turn_id);
    const fingerprint = createHash("sha256").update(content).digest("hex");
    const phase = first(payload.phase, payload.channel); const itemId = first(payload.id, payload.item_id);
    const itemKey = scope.index + ":" + role + ":" + itemId;
    const representation = form + ":" + kind;
    // 空的item_started也登记身份，后续完整文本更新同一事件，而不是再造一条回复。
    let existing = itemId ? this.itemIds.get(itemKey) : undefined;
    if (content) existing ??= [...this.entries].reverse().find(e => {
      const alias = (providerTurn === scope.id || e.providerTurn === scope.id) && [...e.forms].some(f => f.startsWith("response_item:")) !== form.startsWith("response_item");
      return e.scope === scope && e.detail.event.kind === role && e.text === fingerprint &&
        (!itemId || !e.itemId || itemId === e.itemId || alias) && (!e.phase || !phase || e.phase === phase) &&
        !e.forms.has(representation) && Math.abs(line - e.lastLine) <= (alias ? 64 : 4) &&
        (!timestamp || !e.detail.event.timestamp || Math.abs(Date.parse(timestamp) - Date.parse(e.detail.event.timestamp)) <= 5_000);
    });
    if (existing) {
      // 迟到的started镜像不能把completed正文回退为片段或空白。
      const completed = existing.forms.has("event_msg:item_completed:" + kind) || [...existing.forms].some(f => f.startsWith("response_item:"));
      if (content && !(form.endsWith(":item_started") && completed)) {
        this.setValue(existing, "output", content); existing.text = fingerprint;
        existing.detail.event.preview = preview(existing.detail.output);
        existing.detail.event.title = title;
        existing.detail.event.status = "recorded";
      }
      this.attach(existing, source, line, form.split(":")[0]!); existing.forms.add(representation);
      if (phase) existing.phase = phase;
      if (itemId) { this.itemIds.set(itemKey, existing); existing.itemKeys.add(itemKey); existing.itemId = itemId; }
      return true;
    }
    const e = this.add(scope, role, content ? title : role === "reasoning" ? "推理文本未提供" : "消息（无可读文本）", content, source, line, form.split(":")[0]!, timestamp);
    if (!content) e.detail.event.status = "unknown";
    e.text = fingerprint; e.phase = phase; e.providerTurn = providerTurn || undefined; e.forms.add(representation);
    if (itemId) { this.itemIds.set(itemKey, e); e.itemKeys.add(itemKey); e.itemId = itemId; }
    return true;
  }
  private tool(scope: Scope, callId: string, name: string, source: unknown, line: number, recordType: string, timestamp: string): Entry {
    const key = scope.index + "\u0000" + callId;
    let entry = this.tools.get(key);
    if (!entry) {
      entry = this.add(scope, "tool", name || "工具调用（名称未记录）", "", source, line, recordType, timestamp);
      entry.detail.event.id = this.sessionId + ":scope:" + scope.index + ":call:" + encodeURIComponent(callId);
      entry.detail.event.callId = callId; entry.detail.event.stepNumber = scope.steps = (scope.steps ?? 0) + 1; entry.detail.event.status = "unknown";
      entry.detail.output = undefined; entry.toolKey = key; this.tools.set(key, entry);
    } else this.attach(entry, source, line, recordType);
    if (name) { entry.detail.event.toolName = name; entry.detail.event.title = name; }
    return entry;
  }
  // call/output 在同一回合键下配对，支持结果先到；exec/wait 保持实际记录，
  // 脚本文本中的 tools.xxx 不会被解析成已执行的子调用。
  private markInvocation(entry: Entry, timestamp: string): void {
    const event = entry.detail.event;
    // 后到的协议镜像不挪动已知开始时间，结果先到时以实际调用时间补齐。
    if (timestamp && (!event.toolCallRecorded || !event.timestamp || Date.parse(timestamp) < Date.parse(event.timestamp))) event.timestamp = timestamp;
    event.toolCallRecorded = true;
  }
  private toolResponse(scope: Scope, payload: Row, source: unknown, line: number, recordType: string, timestamp: string): boolean {
    const kind = typeName(payload.type);
    if (!["function_call", "custom_tool_call", "function_call_output", "custom_tool_call_output"].includes(kind)) return false;
    const callId = first(payload.call_id, payload.callId);
    if (!callId) {
      // 无call_id不能靠相邻位置配对；显示实际名称与返回，保留未关联标记。
      if (kind.endsWith("_output") && (payload.id || payload.name)) {
        const entry = this.add(scope, "tool", str(payload.name) || "未关联工具返回", payload.output, source, line, recordType, timestamp);
        entry.detail.event.toolName = [str(payload.namespace), str(payload.name)].filter(Boolean).join(".") || "未关联工具返回";
        entry.detail.event.status = outcome(payload.output, true);
        entry.detail.event.toolResultRecorded = true;
        entry.detail.event.resultPreview = preview(entry.detail.output);
        entry.detail.metadata = { ...entry.detail.metadata, unpairedResult: true };
        return true;
      }
      this.note("Tool record missing call_id at line " + line); return false;
    }
    const call = kind === "function_call" || kind === "custom_tool_call";
    const entry = this.tool(scope, callId, str(payload.name), source, line, recordType, timestamp);
    if (call) {
      this.markInvocation(entry, timestamp);
      const input = kind === "custom_tool_call" ? payload.input : parse(payload.arguments);
      this.setValue(entry, "input", input ?? "");
      entry.detail.event.preview = preview(entry.detail.input);
    } else {
      entry.detail.event.toolResultRecorded = true;
      const output = payload.output ?? payload.result ?? "";
      this.setValue(entry, "output", output); entry.detail.event.endTime = timestamp || undefined;
      const explicitStatus = outcome(payload, false);
      this.mergeStatus(entry, explicitStatus === "unknown" ? outcome(output, true) : explicitStatus);
      const elapsed = duration(payload) ?? duration(row(parse(output)));
      if (elapsed !== undefined) entry.detail.event.durationMs = elapsed;
      if (!entry.detail.event.preview) entry.detail.event.preview = preview(entry.detail.output);
      if (entry.detail.event.toolName === "spawn_agent") this.mergeChildren(entry, output);
    }
    if (call && entry.detail.output !== undefined && entry.detail.event.toolName === "spawn_agent") this.mergeChildren(entry, entry.detail.output);
    return true;
  }
  // 明确的 begin/end 与 call/output 归到同一工具记录，补上退出码、时长和子会话 ID。
  private toolLifecycle(scope: Scope, payload: Row, source: unknown, line: number, recordType: string, timestamp: string): boolean {
    const kind = typeName(payload.type);
    const families: Record<string, string> = { exec_command: "exec_command", mcp_tool_call: "mcp_tool", patch_apply: "apply_patch", collab_agent_spawn: "spawn_agent", collab_waiting: "wait_agent", collab_close: "interrupt_agent" };
    const family = Object.keys(families).find(key => kind === key + "_begin" || kind === key + "_end");
    if (!family) return false;
    const callId = first(payload.call_id, payload.callId);
    if (!callId) { this.note("Lifecycle record missing call_id at line " + line); return false; }
    const invocation = row(payload.invocation);
    const name = family === "mcp_tool_call" ? first(payload.name, invocation.tool) ? "mcp." + first(invocation.server, payload.server) + "." + first(payload.name, invocation.tool) : "mcp_tool" : families[family]!;
    const entry = this.tool(scope, callId, name, source, line, recordType, timestamp);
    const begin = kind.endsWith("_begin");
    if (begin) {
      this.markInvocation(entry, timestamp);
      if (entry.detail.output === undefined) entry.detail.event.status = "running";
      this.setValue(entry, "input", payload.command ?? invocation.arguments ?? payload.changes ?? payload);
      entry.detail.event.preview = preview(entry.detail.input);
    } else {
      entry.detail.event.toolResultRecorded = true;
      const output = payload.aggregated_output ?? payload.output ?? payload.result ?? payload;
      this.setValue(entry, "output", output);
      const explicitStatus = outcome(payload, false);
      this.mergeStatus(entry, explicitStatus === "unknown" ? outcome(output, true) : explicitStatus);
      entry.detail.event.endTime = timestamp || undefined;
      entry.detail.event.durationMs = duration(payload) ?? entry.detail.event.durationMs;
      entry.detail.event.truncated ||= payload.truncated === true || payload.output_truncated === true || number(payload.bytes_truncated) !== undefined && Number(payload.bytes_truncated) > 0 || /command output truncated for persistence/.test(str(output)) || undefined;
      if (family === "collab_agent_spawn") this.mergeChildren(entry, payload);
      if (!entry.detail.event.preview) entry.detail.event.preview = preview(entry.detail.output);
    }
    return true;
  }
}
