import { summarizeExecution } from "../core/execution.js";
import type { ExecutionDTO, SessionSummary, TimelineDTO, TraceDetailDTO } from "../core/contracts.ts";
import { CodexNormalizer } from "../adapters/codex/normalizer.ts";
import { CodexSessionRepository } from "../adapters/codex/session-repository.ts";
import type { SessionCursor } from "../adapters/codex/session-repository.ts";

interface CachedSession {
  normalizer: CodexNormalizer; cursor: SessionCursor; summary?: SessionSummary;
  execution?: ExecutionDTO; executionRevision?: number; revision: number; diagnostics: string[]; queue: Promise<void>; abort: AbortController;
}
const MAX_SESSIONS = 4;
const MAX_PAGE = 300;
const MAX_EVENTS = 3_000;

/** Service 编排来源增量读取与分页；没有可见面板请求时不启动 watcher 或后台扫描。 */
export class TraceService {
  private readonly sessions = new Map<string, CachedSession>();
  private nextRevision = 0;
  private disposed = false;
  constructor(private readonly repository: CodexSessionRepository) {}

  private active(): void {
    if (this.disposed) throw new Error("Trace service has been disposed");
  }
  // 每会话独立保存游标和 normalizer，LRU 限制总量；没有全局“当前聊天”缓存。
  private entry(id: string): CachedSession {
    this.active();
    let value = this.sessions.get(id);
    if (!value) {
      value = {
        normalizer: new CodexNormalizer(id), cursor: this.repository.createCursor(), revision: 0,
        diagnostics: [], queue: Promise.resolve(), abort: new AbortController(),
      };
      this.sessions.set(id, value);
      while (this.sessions.size > MAX_SESSIONS) {
        const oldest = this.sessions.keys().next().value!;
        const evicted = this.sessions.get(oldest)!;
        this.sessions.delete(oldest);
        evicted.abort.abort();
      }
    } else {
      this.sessions.delete(id); this.sessions.set(id, value);
    }
    return value;
  }

  private async refresh(id: string): Promise<CachedSession> {
    const value = this.entry(id);
    // 同会话请求排队使用一个游标，防止重复消费追加字节；单次错误不堵塞后续重试。
    const operation = value.queue.catch(() => {}).then(async () => {
      this.active();
      const result = await this.repository.readIncremental(id, value.cursor,
        (record, line) => value.normalizer.ingest(record, line),
        () => { value.normalizer = new CodexNormalizer(id); },
        value.abort.signal);
      this.active();
      value.summary = result.summary;
      value.diagnostics = result.diagnostics;
      if (result.changed || value.revision === 0) value.revision = ++this.nextRevision;
    });
    value.queue = operation;
    await operation;
    return value;
  }

  getStats(): { cachedSessions: number; activeSubscriptions: number } {
    return { cachedSessions: this.sessions.size, activeSubscriptions: 0 };
  }

  async listSessions(): Promise<SessionSummary[]> {
    this.active();
    return this.repository.listSessions();
  }

  // 分页面向有限的归一化窗口，不承诺回读全部旧历史；列表不携带详情正文。
  async readTimeline(id: string, before?: number, limit = 100, sinceRevision?: number): Promise<TimelineDTO> {
    const value = await this.refresh(id);
    const all = value.normalizer.snapshot().slice(-MAX_EVENTS);
    if (value.executionRevision !== value.revision) { value.execution = summarizeExecution(all.map(detail => detail.event)); value.executionRevision = value.revision; }
    const count = Math.max(1, Math.min(MAX_PAGE, Number.isFinite(limit) ? Math.floor(limit) : 100));
    const end = before === undefined ? all.length : Math.max(0, Math.min(all.length, Number.isFinite(before) ? Math.floor(before) : all.length));
    const start = Math.max(0, end - count);
    const diagnostics = [...new Set([...value.diagnostics, ...value.normalizer.diagnostics()])];
    if (all.length >= MAX_EVENTS) diagnostics.push("仅保留最近 3000 个事件；更早记录未包含在当前分页中。");
    return {
      session: { ...value.summary!, model: value.summary!.model ?? all.findLast(detail => detail.event.model)?.event.model }, events: all.slice(start, end).map(detail => structuredClone(detail.event)),
      total: all.length, hasMore: start > 0, nextBefore: start > 0 ? start : undefined,
      revision: value.revision, generation: value.cursor.generation, diagnostics: diagnostics.slice(0, 24), metrics: value.normalizer.getMetrics(), execution: sinceRevision === value.revision ? undefined : structuredClone(value.execution),
    };
  }

  // 查找限定在请求会话内，复制 DTO 后返回，避免界面改动服务端缓存。
  async readDetail(id: string, eventId: string): Promise<TraceDetailDTO> {
    const value = await this.refresh(id);
    const detail = value.normalizer.snapshot().find(item => item.event.id === eventId);
    if (!detail) throw new Error("Event is unavailable or outside the retained history window");
    return structuredClone(detail);
  }

  /** 仅认可原始头中明确的父子链，目录、标题和活跃时间不构成关联。 */
  async isRelatedTo(rootId: string, candidateId: string): Promise<boolean> {
    this.active();
    if (rootId === candidateId) return true;
    let current = candidateId;
    const seen = new Set<string>();
    // 每跳重新读取明确父身份；链断开、循环或读取失败都不能扩大面板的可读范围。
    for (let depth = 0; depth < 16 && !seen.has(current); depth++) {
      seen.add(current);
      try {
        const { summary } = await this.repository.resolve(current, true);
        if (!summary.parentId) return false;
        if (summary.parentId === rootId) return true;
        current = summary.parentId;
      } catch { return false; }
    }
    return false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.repository.dispose();
    for (const value of this.sessions.values()) value.abort.abort();
    this.sessions.clear();
  }
}
