import assert from "node:assert/strict";
import test from "node:test";
import { appendFile, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { zstdCompressSync } from "node:zlib";
import { CodexSessionRepository } from "../src/adapters/codex/session-repository.ts";
import { TraceService } from "../src/reader/trace-service.ts";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const C = "00000000-0000-4000-8000-000000000003";
function json(value: unknown): string { return JSON.stringify(value) + "\n"; }
function header(id: string, parentId?: string): string {
  return json({ timestamp: "2026-11-30T00:00:00Z", type: "session_meta", payload: {
    id, cwd: "/synthetic/project", timestamp: "2026-11-30T00:00:00Z",
    ...(parentId ? { source: { subagent: { spawn: { parent_thread_id: parentId, agent_nickname: "test-child" } } } } : {}),
  } });
}
function message(value: string, turn = "turn-one"): string {
  return json({ timestamp: "2026-11-30T00:00:01Z", type: "event_msg",
    payload: { type: "user_message", message: value, turn_id: turn } });
}
async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
  const home = await mkdtemp(join(tmpdir(), "agentus-reader-"));
  t.after(async () => {
    assert.equal(dirname(resolve(home)), resolve(tmpdir()));
    assert.ok(basename(home).startsWith("agentus-reader-"));
    await rm(home, { recursive: true, force: true });
  });
  const sessions = join(home, "sessions", "2026", "11", "30");
  await mkdir(sessions, { recursive: true });
  await mkdir(join(home, "archived_sessions"), { recursive: true });
  const path = (id: string) => join(sessions, "rollout-2026-11-30T00-00-00-" + id + ".jsonl");
  const repository = new CodexSessionRepository(home);
  const service = new TraceService(repository);
  t.after(async () => service.dispose());
  return { home, sessions, path, repository, service };
}

test("明文追加只读取新增正文，无变化时 revision 和字节数稳定", async t => {
  const f = await fixture(t);
  const initial = header(A) + message("first");
  await writeFile(f.path(A), initial);
  const first = await f.service.readTimeline(A);
  assert.equal(f.repository.getStats().payloadBytesRead, Buffer.byteLength(initial));
  const added = message("second", "turn-two");
  await appendFile(f.path(A), added);
  const second = await f.service.readTimeline(A);
  assert.equal(f.repository.getStats().payloadBytesRead, Buffer.byteLength(initial + added));
  assert.ok(second.revision > first.revision);
  assert.equal(second.generation, first.generation);
  assert.deepEqual(second.events.filter(e => e.kind === "user").map(e => e.preview), ["first", "second"]);
  const counters = f.repository.getStats();
  const unchanged = await f.service.readTimeline(A);
  assert.equal(unchanged.revision, second.revision);
  assert.deepEqual(f.repository.getStats(), counters);
  assert.ok(counters.verificationBytesRead <= 128);
  assert.equal(counters.scans, 1);
});

test("UTF-8 半行跨刷新保存，换行前不提前展示", async t => {
  const f = await fixture(t);
  await writeFile(f.path(A), header(A));
  await f.service.readTimeline(A);
  const line = Buffer.from(message("你好世界"));
  const split = line.indexOf(Buffer.from("好")) + 1;
  await appendFile(f.path(A), line.subarray(0, split));
  const partial = await f.service.readTimeline(A);
  assert.equal(partial.events.filter(e => e.kind === "user").length, 0);
  assert.ok(partial.diagnostics.some(value => value.includes("未完成")));
  await appendFile(f.path(A), line.subarray(split));
  const complete = await f.service.readTimeline(A);
  assert.equal(complete.events.find(e => e.kind === "user")?.preview, "你好世界");
  assert.ok(!complete.diagnostics.some(value => value.includes("未完成")));
});

test("文件截断后切换 generation，旧事件与半行不会串入", async t => {
  const f = await fixture(t);
  await writeFile(f.path(A), header(A) + message("old".repeat(500)) + '{"pending":');
  const before = await f.service.readTimeline(A);
  const replacement = header(A) + message("new");
  await writeFile(f.path(A), replacement);
  const after = await f.service.readTimeline(A);
  assert.ok(after.revision > before.revision);
  assert.ok(after.generation > before.generation);
  assert.deepEqual(after.events.filter(e => e.kind === "user").map(e => e.preview), ["new"]);
  assert.ok(!after.diagnostics.some(value => value.includes("未完成")));
  assert.equal(after.events.find(e => e.kind === "user")?.rawRefs[0]?.line, 2);
});

test("同长度原子替换会重建状态", async t => {
  const f = await fixture(t);
  const one = header(A) + message("old");
  const two = header(A) + message("new");
  assert.equal(Buffer.byteLength(one), Buffer.byteLength(two));
  await writeFile(f.path(A), one);
  const first = await f.service.readTimeline(A);
  const staged = join(f.sessions, "replacement.tmp");
  await writeFile(staged, two);
  await rename(staged, f.path(A));
  const second = await f.service.readTimeline(A);
  assert.ok(second.revision > first.revision);
  assert.equal(second.events.find(e => e.kind === "user")?.preview, "new");
});

test("A/B 内容、详情和分页隔离，只读源文件内容与 mtime 保持不变", async t => {
  const f = await fixture(t);
  const a = header(A) + message("only-A") + message("A-next", "turn-two");
  const b = header(B) + message("only-B");
  await writeFile(f.path(A), a);
  await writeFile(f.path(B), b);
  const aStat = await stat(f.path(A)); const bStat = await stat(f.path(B));
  const [aView, bView] = await Promise.all([f.service.readTimeline(A, undefined, 1), f.service.readTimeline(B)]);
  assert.equal(aView.events.length, 1); assert.equal(aView.hasMore, true);
  assert.ok(!bView.events.some(e => e.preview.includes("only-A")));
  const previous = await f.service.readTimeline(A, aView.nextBefore, 10);
  assert.ok(previous.events.some(e => e.preview.includes("only-A")));
  const bEvent = bView.events.find(e => e.kind === "user")!;
  await assert.rejects(f.service.readDetail(A, bEvent.id), /unavailable/);
  const detail = await f.service.readDetail(B, bEvent.id);
  detail.event.preview = "mutated";
  assert.equal((await f.service.readDetail(B, bEvent.id)).event.preview, "only-B");
  assert.equal(await readFile(f.path(A), "utf8"), a);
  assert.equal(await readFile(f.path(B), "utf8"), b);
  assert.equal((await stat(f.path(A))).mtimeMs, aStat.mtimeMs);
  assert.equal((await stat(f.path(B))).mtimeMs, bStat.mtimeMs);
});

test("列表仅含history来源，关联只来自明确parent链，拒绝路径身份", async t => {
  const f = await fixture(t);
  await writeFile(f.path(A), header(A) + message("root"));
  await writeFile(f.path(B), header(B, A) + message("child"));
  await writeFile(f.path(C), header(C) + message("unrelated"));
  await writeFile(join(f.home, "auth.json"), '{"syntheticSecret":"must-not-read"}');
  const list = await f.service.listSessions();
  assert.equal(list.length, 3);
  assert.equal(list.find(e => e.id === B)?.parentId, A);
  assert.equal(await f.service.isRelatedTo(A, B), true);
  assert.equal(await f.service.isRelatedTo(A, C), false);
  await assert.rejects(f.repository.resolve("../auth"), /Invalid/);
  await assert.rejects(f.repository.resolve("auth"), /not found/);
  assert.equal(await readFile(join(f.home, "auth.json"), "utf8"), '{"syntheticSecret":"must-not-read"}');
});

test("Zstandard历史流式读取，重复刷新不重复解压", async t => {
  const f = await fixture(t);
  const compressedPath = join(f.home, "archived_sessions", A + ".jsonl.zst");
  await writeFile(compressedPath, zstdCompressSync(Buffer.from(header(A) + message("compressed"))));
  const view = await f.service.readTimeline(A);
  assert.equal(view.events.find(e => e.kind === "user")?.preview, "compressed");
  assert.ok(view.diagnostics.some(value => value.includes("压缩")));
  const counters = f.repository.getStats();
  const second = await f.service.readTimeline(A);
  assert.equal(second.revision, view.revision);
  assert.deepEqual(f.repository.getStats(), counters);
  assert.ok(counters.decompressedBytesRead > 0);
});

test("坏行与超长记录被明确诊断，后续完整行仍可读取", async t => {
  const f = await fixture(t);
  await writeFile(f.path(A), header(A) + "bad-json\n" + "x".repeat(2 * 1024 * 1024 + 1) + "\n" + message("after-invalid"));
  const view = await f.service.readTimeline(A);
  assert.ok(view.diagnostics.some(value => value.includes("无法解析")));
  assert.ok(view.diagnostics.some(value => value.includes("2 MiB")));
  assert.equal(view.events.find(e => e.kind === "user")?.preview, "after-invalid");
  f.service.dispose();
  await assert.rejects(f.service.readTimeline(A), /disposed/);
});

test("同 inode 覆写变长时，首尾指纹可识别重新生成的日志", async t => {
  const f = await fixture(t);
  await writeFile(f.path(A), header(A) + message("old"));
  await f.service.readTimeline(A);
  await writeFile(f.path(A), header(A) + message("replacement-content"));
  const view = await f.service.readTimeline(A);
  assert.deepEqual(view.events.filter(e => e.kind === "user").map(e => e.preview), ["replacement-content"]);
});

test("压缩历史末行无换行仍可读，并从压缩头验证明确父子关系", async t => {
  const f = await fixture(t);
  await writeFile(f.path(A), header(A));
  const compressedPath = join(f.home, "archived_sessions", B + ".jsonl.zst");
  const bytes = Buffer.from((header(B, A) + message("last-without-newline")).trimEnd());
  await writeFile(compressedPath, zstdCompressSync(bytes));
  const view = await f.service.readTimeline(B);
  assert.equal(view.events.find(e => e.kind === "user")?.preview, "last-without-newline");
  assert.ok(!view.diagnostics.some(value => value.includes("未完成")));
  assert.equal(await f.service.isRelatedTo(A, B), true);
});

test("源头身份不匹配不绑定，损坏压缩文件明确显示不完整", async t => {
  const f = await fixture(t);
  await writeFile(f.path(A), header(B) + message("wrong-source"));
  await assert.rejects(f.service.readTimeline(A), /identity/);
  await writeFile(join(f.home, "archived_sessions", C + ".jsonl.zst"), Buffer.from("not-zstandard"));
  await assert.rejects(f.service.readTimeline(C), /metadata header cannot be decoded/);
});

test("缓存最多四会话，淘汰后可重读，服务没有后台订阅", async t => {
  const f = await fixture(t);
  for (let i = 0; i < 5; i++) {
    const id = "synthetic-session-" + i;
    await writeFile(join(f.sessions, id + ".jsonl"), header(id) + message("session-" + i));
  }
  for (let i = 0; i < 5; i++) await f.service.readTimeline("synthetic-session-" + i);
  assert.deepEqual(f.service.getStats(), { cachedSessions: 4, activeSubscriptions: 0 });
  const again = await f.service.readTimeline("synthetic-session-0");
  assert.equal(again.events.find(e => e.kind === "user")?.preview, "session-0");
  assert.equal(f.service.getStats().cachedSessions, 4);
  f.service.dispose();
  assert.deepEqual(f.service.getStats(), { cachedSessions: 0, activeSubscriptions: 0 });
});

test("原地改写不会沿用旧首行的父子关系", async t => {
  const f = await fixture(t);
  await writeFile(f.path(A), header(A));
  await writeFile(f.path(B), header(B, A) + message("child"));
  assert.equal(await f.service.isRelatedTo(A, B), true);
  await f.service.readTimeline(B);
  await writeFile(f.path(B), header(B) + message("rewritten"));
  assert.equal(await f.service.isRelatedTo(A, B), false);
  const view = await f.service.readTimeline(B);
  assert.equal(view.session.parentId, undefined);
  assert.equal(view.events.find(e => e.kind === "user")?.preview, "rewritten");
});

test("超过 64 KiB 的完整首条 metadata 仍须验证身份", async t => {
  const f = await fixture(t);
  const largeHeader = json({ type: "session_meta", timestamp: "2026-11-30T00:00:00Z",
    payload: { id: A, cwd: "/synthetic/large-header", instructions: "x".repeat(100 * 1024) } });
  await writeFile(f.path(A), largeHeader + message("after-large-header"));
  const view = await f.service.readTimeline(A);
  assert.equal(view.session.cwd, "/synthetic/large-header");
  assert.equal(view.events.find(e => e.kind === "user")?.preview, "after-large-header");
  assert.equal(view.generation, 1);
});

test("缺失、错误类型、损坏、未完成或超限 metadata 均拒绝绑定", async t => {
  const f = await fixture(t);
  const cases = [
    { data: json({ type: "session_meta", payload: {} }), error: /no session identity/ },
    { data: json({ type: "event_msg", payload: { id: A } }), error: /header is missing/ },
    { data: "{broken-header}\n", error: /header is malformed/ },
    { data: header(A).trimEnd(), error: /header is incomplete/ },
    { data: json({ type: "session_meta", payload: { id: A, instructions: "x".repeat(2 * 1024 * 1024) } }), error: /2 MiB limit/ },
    { data: header(B), error: /identity mismatch/ },
  ];
  for (const value of cases) {
    await writeFile(f.path(A), value.data);
    const repository = new CodexSessionRepository(f.home);
    await assert.rejects(repository.resolve(A), value.error);
  }
});


test("会话标题索引仅改善显示，身份与来源仍来自验证后的metadata", async t => {
  const f = await fixture(t);
  await writeFile(f.path(A), header(A) + message("Synthetic prompt"));
  await writeFile(join(f.home, "session_index.jsonl"), json({ id: A, thread_name: "旧标题" }) + json({ id: B, thread_name: "其他聊天" }) + json({ id: A, thread_name: "真实选择的合成聊天" }));
  const timeline = await f.service.readTimeline(A);
  assert.equal(timeline.session.id, A);
  assert.equal(timeline.session.title, "真实选择的合成聊天");
  assert.deepEqual(timeline.events.filter(event => event.kind === "user").map(event => event.preview), ["Synthetic prompt"]);
  assert.equal((await f.repository.listSessions())[0].id, A);
});

test("标题索引缺失仍可显示已保存模型，模型来源为最近上下文而非猜测", async t => {
  const f = await fixture(t);
  await writeFile(f.path(A), header(A) + json({ type: "turn_context", payload: { model: "synthetic-context-model" } }) + message("Synthetic prompt"));
  const timeline = await f.service.readTimeline(A);
  assert.equal(timeline.session.title, A);
  assert.equal(timeline.session.model, "synthetic-context-model");
});

test("前后分页使用稳定回合编号，整段统计不随三条窗口改变", async t => {
  const f = await fixture(t);
  await writeFile(f.path(A), header(A) + Array.from({ length: 12 }, (_, i) => message("synthetic-" + i, "t-" + i)).join(""));
  const latest = await f.service.readTimeline(A, undefined, 3);
  assert.deepEqual(latest.events.map(e => e.turnNumber), [10, 11, 12]);
  const older = await f.service.readTimeline(A, latest.nextBefore, 3);
  assert.deepEqual(older.events.map(e => e.turnNumber), [7, 8, 9]);
  assert.equal(latest.metrics?.statistics?.turns, 12); assert.equal(older.metrics?.statistics?.turns, 12);
  assert.equal(older.metrics?.statistics?.userMessages, 12);
});

test("过程摘要按版本缓存，无变化不重复传输，追加后包含新的用户分段", async t => {
  const f = await fixture(t); await writeFile(f.path(A), header(A) + message("first", "a"));
  const first = await f.service.readTimeline(A); assert.ok(first.execution);
  const same = await f.service.readTimeline(A, undefined, 1, first.revision); assert.equal(same.execution, undefined);
  await appendFile(f.path(A), message("supplement", "a"));
  const added = await f.service.readTimeline(A, undefined, 1, first.revision);
  assert.equal(added.execution?.segments.filter(s => s.inputId).length, 2);
});


test("服务退出中断已启动的共享目录扫描，关闭后不再开启新的扫描", async t => {
  const f = await fixture(t);
  await Promise.all(Array.from({ length: 64 }, (_, i) => writeFile(join(f.sessions, `synthetic-${i}.jsonl`), header(A))));
  const pending = assert.rejects(f.repository.listSessions(), /abort/i);
  assert.equal(f.repository.getStats().scans, 1);
  f.service.dispose(); await pending;
  await assert.rejects(f.repository.listSessions(), /abort/i);
  assert.equal(f.repository.getStats().scans, 1);
});
for (const compressed of [false, true]) test(`退出取消正在进行的${compressed ? "压缩" : "明文"}读取，不继续消费整个来源`, async t => {
  const f = await fixture(t), text = header(A) + message("synthetic ".repeat(1000)).repeat(256);
  const file = f.path(A) + (compressed ? ".zst" : "");
  await writeFile(file, compressed ? zstdCompressSync(Buffer.from(text)) : text);
  let consumed = 0;
  await assert.rejects(f.repository.readIncremental(A, f.repository.createCursor(), () => { if (++consumed === 1) f.service.dispose(); }, () => {}), /abort/i);
  assert.ok(consumed < 257); assert.equal(f.service.getStats().cachedSessions, 0);
});
