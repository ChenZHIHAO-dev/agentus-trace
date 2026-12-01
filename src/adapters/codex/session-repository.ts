import { createReadStream } from "node:fs";
import { open, readdir, realpath, stat, lstat } from "node:fs/promises";
import type { Stats } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { createZstdDecompress } from "node:zlib";
import type { SessionSummary } from "../../core/contracts.ts";

const CHUNK_BYTES = 64 * 1024;
const MAX_LINE_BYTES = 2 * 1024 * 1024;
const MAX_DECOMPRESSED_BYTES = 256 * 1024 * 1024;
const INDEX_TTL_MS = 10_000;
const MAX_HEADERS = 128;
type Row = Record<string, unknown>;
interface Source { path: string; size: number; modified: number; identity: string; summary?: SessionSummary; }
export interface RepositoryStats {
  scans: number; payloadBytesRead: number; verificationBytesRead: number; decompressedBytesRead: number;
}
/** 明文 offset 按字节计；pending 保存未换行的原始字节，避免拆断 UTF-8 后提前解析。
 * generation 是来源代次；截断/替换时重置半行、行号和上层归一化状态。 */
export interface SessionCursor {
  path: string; identity: string; offset: number; line: number; pending: Buffer;
  prefix: Buffer; tail: Buffer; discarding: boolean; modified: number; changedAt: number;
  generation: number; initialized: boolean; diagnostics: string[];
}
export interface DeltaResult { summary: SessionSummary; changed: boolean; generation: number; diagnostics: string[]; }
function object(value: unknown): Row {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
}
function text(value: unknown): string { return typeof value === "string" ? value : ""; }
function first(...values: unknown[]): string { return values.map(text).find(Boolean) ?? ""; }
function identity(value: Stats): string { return [value.dev, value.ino, value.birthtimeMs].join(":"); }
function validId(id: string): void {
  if (!/^[a-zA-Z0-9_-]{1,160}$/.test(id)) throw new Error("Invalid session identity");
}
function idFromPath(path: string): string | undefined {
  const name = basename(path).replace(/\.jsonl(?:\.zst|\.zstd)?$/i, "");
  const uuid = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(name);
  if (uuid) return uuid[1];
  return !name.startsWith("rollout-") && /^[a-zA-Z0-9_-]{1,160}$/.test(name) ? name : undefined;
}
function note(cursor: SessionCursor, message: string): void {
  if (!cursor.diagnostics.includes(message) && cursor.diagnostics.length < 20) cursor.diagnostics.push(message);
}
function freshCursor(): SessionCursor {
  return { path: "", identity: "", offset: 0, line: 0, pending: Buffer.alloc(0), prefix: Buffer.alloc(0),
    tail: Buffer.alloc(0), discarding: false, modified: 0, changedAt: 0, generation: 0, initialized: false, diagnostics: [] };
}

/** DAO读取history与可选会话标题索引；不打开认证、配置或原始SQLite。 */
export class CodexSessionRepository {
  readonly home: string;
  private readonly roots: string[];
  private index = new Map<string, Source>();
  private indexedAt = 0;
  private indexed = false;
  private scan?: Promise<void>;
  private readonly lifetime = new AbortController();
  /** 整个服务退出时取消共享目录扫描/首条读取，不能仅取消正文流。 */
  dispose(): void { this.lifetime.abort(); this.index.clear(); this.headers.clear(); this.titles.clear(); }
  private headers = new Map<string, SessionSummary>();
  private titles = new Map<string, string>();
  private titlesCheckedAt = 0;
  private counters: RepositoryStats = { scans: 0, payloadBytesRead: 0, verificationBytesRead: 0, decompressedBytesRead: 0 };

  constructor(home = process.env.CODEX_HOME || join(homedir(), ".codex")) {
    this.home = resolve(home);
    this.roots = [join(this.home, "sessions"), join(this.home, "archived_sessions")];
  }
  getStats(): RepositoryStats { return { ...this.counters }; }
  createCursor(): SessionCursor { return freshCursor(); }

  // 这里只扫描路径和文件元信息；文件名用于定位候选，绑定前仍需验证完整首条 metadata。
  private async buildIndex(force = false): Promise<void> {
    this.lifetime.signal.throwIfAborted();
    if (!force && this.indexed && Date.now() - this.indexedAt < INDEX_TTL_MS) return;
    if (this.scan) return this.scan;
    this.scan = (async () => {
      const next = new Map<string, Source>();
      this.counters.scans++;
      const walk = async (directory: string): Promise<void> => {
        let entries;
        try { entries = await readdir(directory, { withFileTypes: true }); }
        catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return; throw error; }
        for (const entry of entries) {
          this.lifetime.signal.throwIfAborted();
          const path = join(directory, entry.name);
          if (entry.isDirectory()) { await walk(path); continue; }
          // 不跟随符号链接；正文只在明确选择某聊天后读取。
          if (!entry.isFile() || !/\.jsonl(?:\.zst|\.zstd)?$/i.test(entry.name)) continue;
          const id = idFromPath(path);
          if (!id) continue;
          let info: Stats;
          try { info = await stat(path); } catch { continue; }
          const previous = next.get(id);
          if (!previous || info.mtimeMs > previous.modified ||
              (info.mtimeMs === previous.modified && path.endsWith(".jsonl"))) {
            next.set(id, { path, size: info.size, modified: info.mtimeMs, identity: identity(info) });
          }
        }
      };
      for (const root of this.roots) await walk(root);
      this.lifetime.signal.throwIfAborted();
      this.index = next;
      this.indexed = true;
      this.indexedAt = Date.now();
    })();
    try { await this.scan; } finally { this.scan = undefined; }
  }

  // 解析实际路径后检查允许的历史根目录，不能通过会话 ID 指定任意文件。
  private async checkedPath(path: string): Promise<string> {
    this.lifetime.signal.throwIfAborted();
    const actual = await realpath(path);
    let allowed = false;
    for (const root of this.roots) {
      let actualRoot: string;
      try { actualRoot = await realpath(root); } catch { continue; }
      const part = relative(actualRoot, actual);
      if (part && part !== ".." && !part.startsWith(".." + (process.platform === "win32" ? "\\" : "/")) && !isAbsolute(part)) {
        allowed = true; break;
      }
    }
    if (!allowed) throw new Error("Session source is outside the allowed history directories");
    return actual;
  }

  /** 身份必须来自完整首条 session_meta；文件名仅用于定位，不能替代内容验证。 */
  private async readHeader(path: string): Promise<Buffer> {
    const compressed = !path.endsWith(".jsonl");
    const input = createReadStream(path, { highWaterMark: CHUNK_BYTES, signal: this.lifetime.signal });
    const decoder = compressed ? createZstdDecompress() : undefined;
    if (decoder) {
      input.on("error", error => decoder.destroy(error));
      input.pipe(decoder);
    }
    const parts: Buffer[] = [];
    let length = 0; let complete = false;
    try {
      for await (const value of decoder ?? input) {
        const chunk = value as Buffer;
        const end = chunk.indexOf(10);
        const part = end < 0 ? chunk : chunk.subarray(0, end);
        length += part.length;
        if (length > MAX_LINE_BYTES) throw new Error("Session metadata header exceeds the 2 MiB limit");
        parts.push(part);
        if (end >= 0) { complete = true; break; }
      }
    } catch (error) {
      this.lifetime.signal.throwIfAborted();
      if (error instanceof Error && error.message.startsWith("Session metadata")) throw error;
      throw new Error("Session metadata header cannot be decoded");
    } finally { input.destroy(); decoder?.destroy(); }
    if (!length) throw new Error("Session metadata header is missing");
    if (!complete && !compressed) throw new Error("Session metadata header is incomplete; waiting for its newline");
    return Buffer.concat(parts, length);
  }

  /** 标题只用于辨认，绝不参与身份绑定；索引缺失仍可按已验证ID读取。 */
  private async displayTitle(id: string, fallback: string): Promise<string> {
    if (Date.now() - this.titlesCheckedAt >= INDEX_TTL_MS) {
      this.titlesCheckedAt = Date.now();
      this.titles.clear();
      const indexPath = join(this.home, "session_index.jsonl");
      let handle;
      try {
        if ((await lstat(indexPath)).isSymbolicLink()) return fallback;
        handle = await open(indexPath, "r");
        const info = await handle.stat();
        const length = Math.min(info.size, MAX_LINE_BYTES);
        const offset = info.size - length;
        const buffer = Buffer.alloc(length);
        const { bytesRead } = await handle.read(buffer, 0, length, offset);
        const value = buffer.subarray(0, bytesRead);
        const start = offset ? value.indexOf(10) + 1 : 0;
        for (const line of value.subarray(start).toString("utf8").split("\n").slice(-2_000)) {
          try {
            const record = object(JSON.parse(line));
            if (text(record.id) && text(record.thread_name)) this.titles.set(text(record.id), text(record.thread_name).slice(0, 512));
          } catch { /* 索引追加时末行可能尚未写完，标题不影响读取。 */ }
        }
      } catch { /* 可选标题索引不存在时保留session_meta标题。 */ }
      finally { await handle?.close(); }
    }
    return this.titles.get(id) || fallback;
  }

  private async summary(id: string, source: Source): Promise<SessionSummary> {
    const info = await stat(source.path);
    const key = source.path + ":" + identity(info);
    const cached = this.headers.get(key);
    if (cached) {
      this.headers.delete(key); this.headers.set(key, cached);
      return { ...cached, title: await this.displayTitle(id, cached.title), updatedAt: info.mtime.toISOString() };
    }
    // 列表最多解读 30 个候选首条记录；长头流式读取，上限与正文单行一致。
    const safe = await this.checkedPath(source.path);
    const header = await this.readHeader(safe);
    let record: Row;
    try { record = object(JSON.parse(header.toString("utf8"))); }
    catch { throw new Error("Session metadata header is malformed"); }
    if (record.type !== "session_meta") throw new Error("Session metadata header is missing");
    // 头中的 ID 必须和请求 ID 相符；标题索引、目录与修改时间都不能代替身份验证。
    const metadata = object(record.payload);
    if (!text(metadata.id)) throw new Error("Session metadata header has no session identity");
    if (metadata.id !== id) {
      throw new Error("Session header identity mismatch; inherited or fork metadata without a verified own header is unsupported");
    }
    const recordedAt = text(record.timestamp);
    const spawn = object(object(object(metadata.source).subagent).spawn);
    const value: SessionSummary = {
      id, title: first(metadata.title, metadata.name, metadata.agent_nickname) || id,
      cwd: text(metadata.cwd), model: text(metadata.model) || undefined,
      startedAt: first(metadata.timestamp, recordedAt) || info.birthtime.toISOString(),
      updatedAt: info.mtime.toISOString(),
      parentId: first(metadata.parent_thread_id, spawn.parent_thread_id) || undefined,
      agentName: first(metadata.agent_nickname, spawn.agent_nickname) || undefined,
    };
    this.headers.set(key, value);
    while (this.headers.size > MAX_HEADERS) this.headers.delete(this.headers.keys().next().value!);
    return { ...value, title: await this.displayTitle(id, value.title) };
  }

  async listSessions(limit = 30): Promise<SessionSummary[]> {
    await this.buildIndex();
    const count = Math.max(1, Math.min(30, Math.floor(limit) || 30));
    const candidates = [...this.index.entries()].sort((a, b) => b[1].modified - a[1].modified).slice(0, count);
    const result: SessionSummary[] = [];
    for (const [id, source] of candidates) {
      this.lifetime.signal.throwIfAborted();
      try { result.push(await this.summary(id, source)); } catch { /* 文件可在列表期间归档。 */ }
    }
    return result;
  }

  private invalidateHeader(path: string): void {
    for (const key of this.headers.keys()) if (key.startsWith(path + ":")) this.headers.delete(key);
  }

  async resolve(id: string, refreshHeader = false): Promise<{ path: string; summary: SessionSummary }> {
    this.lifetime.signal.throwIfAborted();
    validId(id);
    if (!this.indexed) await this.buildIndex();
    let source = this.index.get(id);
    if (!source) { await this.buildIndex(true); source = this.index.get(id); }
    if (!source) throw new Error("Session not found in local Codex history");
    try {
      await this.checkedPath(source.path);
      if (refreshHeader) this.invalidateHeader(source.path);
      return { path: source.path, summary: await this.summary(id, source) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      await this.buildIndex(true);
      const moved = this.index.get(id);
      if (!moved) throw new Error("Session source is no longer available");
      await this.checkedPath(moved.path);
      return { path: moved.path, summary: await this.summary(id, moved) };
    }
  }

  /** 每次调用读取新增正文；只在内容变化时做最多 128 字节的首尾指纹验证。 */
  async readIncremental(
    id: string, cursor: SessionCursor, onRecord: (record: unknown, line: number) => void,
    onReset: () => void, signal?: AbortSignal,
  ): Promise<DeltaResult> {
    signal = signal ? AbortSignal.any([signal, this.lifetime.signal]) : this.lifetime.signal;
    signal.throwIfAborted();
    const located = await this.resolve(id);
    const safe = await this.checkedPath(located.path);
    const handle = await open(safe, "r");
    try {
      const info = await handle.stat();
      const compressed = !safe.endsWith(".jsonl");
      // 无变化复用游标；增长前用短首尾锚点检查明显覆写，避免把重建文件当普通追加。
      const same = cursor.initialized && cursor.path === located.path && cursor.identity === identity(info);
      let reset = !same || info.size < cursor.offset ||
        (info.size === cursor.offset && (info.mtimeMs !== cursor.modified || info.ctimeMs !== cursor.changedAt));
      if (same && info.size === cursor.offset && info.mtimeMs === cursor.modified && info.ctimeMs === cursor.changedAt) {
        return { summary: located.summary, changed: false, generation: cursor.generation, diagnostics: this.diagnostics(cursor) };
      }
      if (compressed && cursor.initialized) reset = true;
      if (!reset && !compressed && cursor.offset > 0) {
        for (const [anchor, position] of [[cursor.prefix, 0], [cursor.tail, cursor.offset - cursor.tail.length]] as const) {
          if (!anchor.length) continue;
          const probe = Buffer.alloc(anchor.length);
          const read = await handle.read(probe, 0, probe.length, position);
          this.counters.verificationBytesRead += read.bytesRead;
          if (read.bytesRead !== anchor.length || !probe.equals(anchor)) { reset = true; break; }
        }
      }
      if (reset) {
        if (cursor.initialized) {
          const indexedSource = this.index.get(id);
          if (indexedSource) {
            this.invalidateHeader(located.path);
            located.summary = await this.summary(id, indexedSource);
          }
        }
        const generation = cursor.generation + 1;
        Object.assign(cursor, freshCursor(), { path: located.path, identity: identity(info), generation, initialized: true });
        // 通知 Service 重建 normalizer，旧调用配对和旧行引用不会延续到新 generation。
        onReset();
      }
      const initialOffset = cursor.offset;
      // 完整换行记录才交给 normalizer；坏行也推进源行号，保证 RawRef 可与源文件核对。
      const consume = (chunk: Buffer): void => {
        signal?.throwIfAborted();
        if (!compressed) {
          if (cursor.prefix.length < 64) cursor.prefix = Buffer.concat([cursor.prefix, chunk]).subarray(0, 64);
          cursor.tail = Buffer.concat([cursor.tail, chunk]).subarray(-64);
        }
        let start = 0;
        while (start < chunk.length) {
          const end = chunk.indexOf(10, start);
          const part = chunk.subarray(start, end < 0 ? chunk.length : end);
          if (!cursor.discarding) {
            if (cursor.pending.length + part.length > MAX_LINE_BYTES) {
              cursor.pending = Buffer.alloc(0); cursor.discarding = true;
              note(cursor, "超过 2 MiB 的单条记录已跳过；视图不完整。");
            } else cursor.pending = Buffer.concat([cursor.pending, part]);
          }
          if (end < 0) break;
          cursor.line++;
          if (!cursor.discarding && cursor.pending.length) {
            let record: unknown; let parsed = false;
            try { record = JSON.parse(cursor.pending.toString("utf8")); parsed = true; }
            catch { note(cursor, "第 " + cursor.line + " 行无法解析；该记录未展示。"); }
            if (parsed) onRecord(record, cursor.line);
          }
          cursor.pending = Buffer.alloc(0); cursor.discarding = false; start = end + 1;
        }
      };
      // 压缩 offset 不是解压后的行位置；变化后从头回放，不使用明文的字节续读逻辑。
      if (compressed) {
        note(cursor, "压缩历史按需流式解压；文件变化后重新读取，不支持压缩流字节游标续读。");
        const source = createReadStream(safe, { start: 0, end: Math.max(0, info.size - 1), signal });
        const decompressor = createZstdDecompress();
        let expanded = 0; let completed = true;
        source.on("data", chunk => { this.counters.payloadBytesRead += Buffer.byteLength(chunk); });
        source.on("error", error => decompressor.destroy(error));
        source.pipe(decompressor);
        try {
          for await (const value of decompressor) {
            const chunk = value as Buffer;
            expanded += chunk.length; this.counters.decompressedBytesRead += chunk.length;
            if (expanded > MAX_DECOMPRESSED_BYTES) {
              completed = false; note(cursor, "解压数据超过 256 MiB 的首读预算，后续记录未展示。"); break;
            }
            consume(chunk);
          }
        } catch (error) {
          if (signal?.aborted) throw error;
          completed = false; note(cursor, "Zstandard 历史未能完整解压；只展示已成功读取的记录。");
        } finally { source.destroy(); decompressor.destroy(); }
        if (completed && cursor.pending.length && !cursor.discarding) {
          let record: unknown; let parsed = false;
          cursor.line++;
          try { record = JSON.parse(cursor.pending.toString("utf8")); parsed = true; }
          catch { note(cursor, "压缩历史末条记录无法解析；该记录未展示。"); }
          if (parsed) onRecord(record, cursor.line);
          cursor.pending = Buffer.alloc(0);
        }
        cursor.offset = info.size;
      } else if (info.size > cursor.offset) {
        const stream = createReadStream(safe, { start: cursor.offset, end: info.size - 1, highWaterMark: CHUNK_BYTES, signal });
        try {
          for await (const value of stream) {
            const chunk = value as Buffer;
            this.counters.payloadBytesRead += chunk.length; cursor.offset += chunk.length; consume(chunk);
          }
        } finally { stream.destroy(); }
      }
      cursor.modified = info.mtimeMs; cursor.changedAt = info.ctimeMs;
      return { summary: located.summary, changed: reset || cursor.offset !== initialOffset,
        generation: cursor.generation, diagnostics: this.diagnostics(cursor) };
    } finally { await handle.close(); }
  }

  private diagnostics(cursor: SessionCursor): string[] {
    return cursor.pending.length || cursor.discarding
      ? [...cursor.diagnostics, "文件末尾有未完成记录，等待换行后再展示。"] : [...cursor.diagnostics];
  }
}
