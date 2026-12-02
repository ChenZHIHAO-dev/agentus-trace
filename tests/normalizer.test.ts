import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CodexNormalizer } from "../src/adapters/codex/normalizer.ts";

function source(type: string, payload: unknown, timestamp = "2026-01-01T00:00:00.000Z") { return { type, payload, timestamp }; }
function event(type: string, extra: Record<string, unknown> = {}) { return source("event_msg", { type, ...extra }); }
function response(type: string, extra: Record<string, unknown> = {}) { return source("response_item", { type, ...extra }); }
function ingest(records: unknown[], session = "test-session", max = 3_000) { const normalizer = new CodexNormalizer(session, max); records.forEach((record, index) => normalizer.ingest(record, index + 1)); return normalizer; }

test("synthetic transcript merges complementary mirrors and preserves typed evidence", async () => {
  const records = JSON.parse((await readFile(new URL("./fixtures/synthetic/normalizer-session.json", import.meta.url), "utf8")).replace(/^\uFEFF/, "")) as unknown[];
  const n = ingest(records, "synthetic-session"); const details = n.snapshot();
  assert.equal(details.filter(item => item.event.kind === "user").length, 1);
  assert.equal(details.filter(item => item.event.kind === "assistant").length, 1);
  const answer = details.find(item => item.event.kind === "assistant")!;
  assert.deepEqual(answer.event.rawRefs.map(ref => ref.line), [9, 10, 11]);
  const tool = details.find(item => item.event.callId === "command-one")!;
  assert.equal(tool.event.status, "succeeded");
  assert.equal(tool.event.durationMs, 400);
  assert.equal(tool.event.rawRefs.length, 4);
  assert.equal(details.find(item => item.event.kind === "reasoning")?.output, "先检查文件，再汇报结果。");
  assert.ok(details.some(item => item.event.title === "用量快照"));
  assert.ok(details.some(item => item.event.title === "上下文压缩"));
  assert.ok(!JSON.stringify(details).includes("synthetic-opaque-not-for-display"));
  assert.ok(n.diagnostics().some(note => note.includes("readable projection")));
});

test("call IDs are isolated across turns and late explicit results stay in their own turn", () => {
  const n = ingest([
    event("task_started", { turn_id: "a" }), response("function_call", { name: "exec_command", call_id: "same", arguments: "{\"cmd\":\"first\"}" }),
    event("task_complete", { turn_id: "a" }), event("task_started", { turn_id: "b" }),
    response("function_call", { name: "exec_command", call_id: "same", arguments: "{\"cmd\":\"second\"}" }),
    response("function_call_output", { turn_id: "a", call_id: "same", output: "Process exited with code 7" }),
    response("function_call_output", { call_id: "same", output: "Process exited with code 0" }),
  ]);
  const calls = n.snapshot().filter(item => item.event.kind === "tool");
  assert.equal(calls.length, 2); assert.notEqual(calls[0]!.event.id, calls[1]!.event.id);
  assert.deepEqual(calls.map(item => [item.event.turnId, item.event.status]), [["a", "failed"], ["b", "succeeded"]]);
});

test("result-before-call pairs by explicit scope and spawn identity, not adjacency", () => {
  const n = new CodexNormalizer("parent");
  n.ingest(response("function_call_output", { turn_id: "a", call_id: "spawn", output: "{\"agent_id\":\"child-one\"}" }), 3);
  n.ingest(response("function_call", { turn_id: "a", call_id: "spawn", name: "spawn_agent", arguments: "{\"message\":\"synthetic task\"}" }), 2);
  const tool = n.snapshot()[0]!;
  assert.equal(tool.event.status, "succeeded"); assert.deepEqual(tool.event.childSessionIds, ["child-one"]);
  assert.deepEqual(tool.input, { message: "synthetic task" });
});

test("unanswered calls remain unknown; only explicit begin records say running", () => {
  const n = ingest([
    response("function_call", { name: "exec_command", call_id: "not-returned", arguments: "{}" }),
    event("exec_command_begin", { call_id: "begun", command: ["synthetic"] }),
    event("task_complete"),
  ]);
  assert.deepEqual(n.snapshot().filter(item => item.event.kind === "tool").map(item => item.event.status), ["unknown", "running"]);
});

test("exec/wait stay faithful and static JavaScript tool names never become executed events", () => {
  const code = "const result = await tools.web__run({search_query:[{q:'synthetic'}]}); text(result);";
  const n = ingest([
    response("custom_tool_call", { call_id: "exec", name: "exec", input: code }),
    response("custom_tool_call_output", { call_id: "exec", output: "Script running with cell ID 12" }),
    response("function_call", { call_id: "wait", name: "wait", arguments: "{\"cell_id\":\"12\"}" }),
    response("function_call_output", { call_id: "wait", output: "Script completed\nsynthetic result" }),
  ]);
  const calls = n.snapshot().filter(item => item.event.kind === "tool");
  assert.deepEqual(calls.map(item => item.event.toolName), ["exec", "wait"]);
  assert.equal(calls[0]!.input, code); assert.equal(calls[0]!.event.status, "running"); assert.equal(calls[1]!.event.status, "succeeded");
});

test("canonical item_completed tool lifecycle reads explicit duration and failure", () => {
  const n = ingest([event("item_completed", { item: { type: "CommandExecution", id: "command", command: ["false"], aggregated_output: "synthetic failure", exit_code: 3, duration_ms: 125, status: "completed" } })]);
  const tool = n.snapshot()[0]!;
  assert.equal(tool.event.kind, "tool"); assert.equal(tool.event.status, "failed"); assert.equal(tool.event.durationMs, 125);
});

test("MCP errors, cancelled status and explicit child spawn links remain distinguishable", () => {
  const n = ingest([
    event("mcp_tool_call_begin", { call_id: "mcp", invocation: { server: "test", tool: "lookup", arguments: { q: "synthetic" } } }),
    event("mcp_tool_call_end", { call_id: "mcp", result: { isError: true, content: [{ type: "text", text: "no result" }] } }),
    response("function_call_output", { call_id: "cancel", output: { status: "cancelled" } }),
    event("collab_agent_spawn_end", { call_id: "spawn", new_thread_id: "explicit-child", success: true }),
  ]);
  assert.deepEqual(n.snapshot().map(item => item.event.status), ["failed", "cancelled", "succeeded"]);
  assert.deepEqual(n.snapshot()[2]!.event.childSessionIds, ["explicit-child"]);
});

test("same-source repeated messages are preserved while explicit item-ID mirrors merge", () => {
  const n = ingest([
    response("message", { id: "one", role: "assistant", content: [{ type: "output_text", text: "OK" }] }),
    response("message", { id: "two", role: "assistant", content: [{ type: "output_text", text: "OK" }] }),
    event("item_completed", { item: { type: "AgentMessage", id: "one", content: [{ type: "Text", text: "OK" }] } }),
  ]);
  const answers = n.snapshot(); assert.equal(answers.length, 2); assert.deepEqual(answers[0]!.event.rawRefs.map(ref => ref.line), [1, 3]);
});

test("unknown events and missing tool IDs keep readable raw evidence", () => {
  const n = ingest([event("future_event", { synthetic_field: "readable" }), response("function_call", { name: "unknown", arguments: "{}" })]);
  assert.equal(n.snapshot().length, 2); assert.ok(JSON.stringify(n.snapshot()).includes("readable"));
  assert.ok(n.diagnostics().some(note => note.includes("missing call_id")));
});

test("foreign thread item records never merge into this thread's answer", () => {
  const n = ingest([response("message", { id: "answer", role: "assistant", content: [{ type: "text", text: "same" }] }), event("item_completed", { thread_id: "another-thread", item: { type: "AgentMessage", id: "answer", content: [{ type: "Text", text: "same" }] } })]);
  assert.equal(n.snapshot().filter(item => item.event.kind === "assistant").length, 1);
  assert.ok(n.diagnostics().some(note => note.includes("Foreign thread")));
});

test("duplicate source lines are idempotent and invalid input is diagnosed", () => {
  const n = new CodexNormalizer("synthetic");
  n.ingest(event("user_message", { message: "hello" }), 1); n.ingest(event("user_message", { message: "hello" }), 1);
  n.ingest(null, 2); n.ingest({}, 0);
  assert.equal(n.snapshot().length, 1); assert.equal(n.diagnostics().length, 2);
});

test("opaque-only reasoning is unavailable and UTF-8 text is bounded with visible truncation", () => {
  const n = ingest([
    response("reasoning", { encrypted_content: "synthetic-secret" }),
    response("function_call_output", { call_id: "large", output: "中".repeat(150_000) }),
  ]);
  const details = n.snapshot(); assert.equal(details[0]!.event.status, "unknown");
  assert.equal(details[1]!.event.truncated, true); assert.ok(Buffer.byteLength(details[1]!.output as string) <= 256 * 1024);
  assert.ok((details[1]!.output as string).includes("truncated")); assert.ok(!JSON.stringify(details).includes("synthetic-secret"));
  assert.ok(details.every(item => item.event.preview.length <= 300));
});

test("recorded output truncation is visible and elapsed gaps do not manufacture a duration", () => {
  const n = ingest([
    response("function_call", { name: "exec_command", call_id: "one", arguments: "{}" }),
    event("exec_command_end", { call_id: "one", aggregated_output: "command output truncated for persistence", exit_code: 0 }),
  ]);
  assert.equal(n.snapshot()[0]!.event.truncated, true); assert.equal(n.snapshot()[0]!.event.durationMs, undefined);
});

test("retention bounds events and removes evicted call-map associations", () => {
  const n = new CodexNormalizer("synthetic", 3);
  for (let line = 1; line <= 20; line++) n.ingest(response("function_call", { call_id: "call-" + line, name: "tool", arguments: "{}" }), line);
  assert.equal(n.snapshot().length, 3); assert.ok(n.diagnostics().some(note => note.includes("retention")));
  n.ingest(response("function_call_output", { call_id: "call-1", output: "synthetic" }), 21);
  assert.equal(n.snapshot().length, 3); assert.equal(n.snapshot()[2]!.event.toolName, undefined);
});

test("aggregate detail memory budget evicts older large bodies without losing summaries", () => {
  const n = new CodexNormalizer("synthetic", 100);
  for (let line = 1; line <= 40; line++) n.ingest(response("function_call_output", { call_id: "large-" + line, output: "x".repeat(180_000) }), line);
  const details = n.snapshot(); assert.equal(details.length, 40);
  assert.ok(Buffer.byteLength(JSON.stringify(details)) <= 8 * 1024 * 1024);
  assert.ok(details.some(item => item.event.truncated)); assert.ok(n.diagnostics().some(note => note.includes("8 MiB")));
});

test("conflicting explicit message IDs are never merged by matching text", () => {
  const n = ingest([
    response("message", { id: "one", role: "assistant", content: [{ type: "text", text: "OK" }] }),
    event("item_completed", { item: { type: "AgentMessage", id: "different", content: [{ type: "Text", text: "OK" }] } }),
  ]);
  assert.equal(n.snapshot().length, 2);
});

test("a transport-complete mirror cannot overwrite an explicit command failure", () => {
  const n = ingest([
    event("exec_command_end", { call_id: "one", aggregated_output: "synthetic failure", exit_code: 9 }),
    response("function_call_output", { call_id: "one", output: "synthetic failure" }),
    event("collab_agent_spawn_end", { call_id: "spawn", new_thread_id: "child", success: true }),
    response("function_call_output", { call_id: "spawn", output: "" }),
  ]);
  assert.equal(n.snapshot()[0]!.event.status, "failed");
  assert.deepEqual(n.snapshot()[1]!.event.childSessionIds, ["child"]);
});

test("malformed-source diagnostics have a bounded retention limit", () => {
  const n = new CodexNormalizer("synthetic");
  for (let line = 1; line <= 200; line++) n.ingest(null, line);
  assert.ok(n.diagnostics().length <= 65);
});

test("opaque fields inside serialized tool-result JSON are also excluded", () => {
  const n = ingest([response("function_call_output", { call_id: "json", output: JSON.stringify({ summary: "readable", encrypted_content: "synthetic-hidden", nested: { base64: "synthetic-opaque" } }) })]);
  const all = JSON.stringify(n.snapshot());
  assert.ok(all.includes("readable")); assert.ok(!all.includes("synthetic-hidden")); assert.ok(!all.includes("synthetic-opaque"));
});

test("replayed source lines older than the retained window cannot create duplicates", () => {
  const n = new CodexNormalizer("synthetic", 2);
  for (let line = 1; line <= 150; line++) n.ingest(event("future_event", { value: line }), line);
  const before = n.snapshot().map(item => item.event.id);
  n.ingest(event("future_event", { value: 1 }), 1);
  assert.deepEqual(n.snapshot().map(item => item.event.id), before);
});


test("saved role, channel, model and usage remain inspectable without inventing a schema", () => {
  const parser = new CodexNormalizer("synthetic-metadata");
  const rows = [
    { type: "turn_context", payload: { turn_id: "t1", model: "synthetic-model" } },
    { type: "response_item", payload: { type: "message", role: "developer", content: [{ type: "input_text", text: "Synthetic developer instructions" }] } },
    { type: "response_item", payload: { type: "message", role: "system", content: [{ type: "input_text", text: "Synthetic system instructions" }] } },
    { type: "response_item", payload: { type: "message", role: "assistant", phase: "commentary", content: [{ type: "output_text", text: "Synthetic progress" }] } },
    { type: "event_msg", payload: { type: "token_count", info: { last_token_usage: { input_tokens: 10, output_tokens: 3 } } } },
  ];
  rows.forEach((value, index) => parser.ingest(value, index + 1));
  const details = parser.snapshot();
  assert.equal(details[1].event.title, "开发者消息");
  assert.equal(details[1].output, "Synthetic developer instructions");
  assert.equal(details[2].event.kind, "system");
  assert.equal(details[3].event.channel, "commentary");
  assert.equal(details[3].event.model, "synthetic-model");
  assert.deepEqual(details[3].event.sourceTypes, ["response_item:message"]);
  assert.deepEqual(details[4].event.usage, { last_token_usage: { input_tokens: 10, output_tokens: 3 } });
  assert.equal(details[3].metadata?.schema, undefined);
});

test("structured tool input and its original argument whitespace are both retained", () => {
  const parser = new CodexNormalizer("synthetic-arguments");
  const args = '{  "code": "line 1\\nline 2", "limit": 3 }';
  parser.ingest({ type: "response_item", payload: { type: "function_call", call_id: "call", name: "exec", arguments: args } }, 1);
  const detail = parser.snapshot()[0];
  assert.deepEqual(detail.input, JSON.parse(args));
  assert.equal((detail.raw[0] as { payload: { arguments: string } }).payload.arguments, args);
  assert.equal(detail.metadata?.argumentEncoding, "json-string");
});


test("schema and usage metadata share the aggregate detail budget", () => {
  const parser = new CodexNormalizer("synthetic-metadata-budget");
  for (let index = 0; index < 60; index++) {
    parser.ingest(index % 2 === 0 ? {
      type: "response_item", payload: { type: "function_call", call_id: `large-${index}`, name: "synthetic_tool", arguments: "{}", tool_schema: { description: "s".repeat(180_000) } },
    } : {
      type: "event_msg", payload: { type: "token_count", info: { note: "u".repeat(180_000), index } },
    }, index + 1);
  }
  const snapshot = parser.snapshot();
  assert.equal(snapshot.length, 60);
  assert.ok(Buffer.byteLength(JSON.stringify(snapshot)) <= 8 * 1024 * 1024);
  assert.ok(snapshot.some(detail => detail.metadata?.schemaOmitted === true));
  assert.ok(snapshot.some(detail => detail.metadata?.usageOmitted === true));
  assert.ok(snapshot.filter(detail => detail.metadata?.schemaOmitted || detail.metadata?.usageOmitted).every(detail => detail.event.truncated));
});

test("provider与界面使用不同ID的同轮次用户镜像归并，重复发送仍保留", () => {
  const parser = new CodexNormalizer("synthetic");
  const provider = (id: string) => response("message", { id, role: "user", content: [{ type: "input_text", text: "合成提问" }], internal_chat_message_metadata_passthrough: { turn_id: "turn-1" } });
  parser.ingest(event("task_started", { turn_id: "turn-1" }), 1);
  parser.ingest(provider("provider-a"), 2);
  for (let line = 3; line < 10; line++) parser.ingest(event("bookkeeping"), line);
  parser.ingest(event("item_completed", { turn_id: "turn-1", item: { type: "UserMessage", id: "runtime-a", content: [{ type: "text", text: "合成提问" }] } }), 10);
  parser.ingest(provider("provider-b"), 11);
  const users = parser.snapshot().filter(detail => detail.event.kind === "user");
  assert.equal(users.length, 2);
  assert.deepEqual(users[0].event.rawRefs.map(ref => ref.line), [2, 10]);
});

test("Reasoning summary_text镜像合并，未关联返回保留真实名称/不同内容", () => {
  const parser = ingest([
    response("reasoning", { id: "reason", summary: [{ type: "summary_text", text: "合成摘要" }] }),
    event("item_completed", { item: { type: "Reasoning", id: "reason", summary_text: ["合成摘要"] } }),
    response("function_call_output", { id: "fco-a", name: "lookup", namespace: "mcp", output: "result A" }),
    response("function_call_output", { id: "fco-b", name: "fetch", namespace: "mcp", output: "result B" }),
  ]);
  const all = parser.snapshot();
  assert.equal(all.filter(detail => detail.event.kind === "reasoning").length, 1);
  assert.deepEqual(all.filter(detail => detail.event.kind === "tool").map(detail => [detail.event.toolName, detail.output]), [["mcp.lookup", "result A"], ["mcp.fetch", "result B"]]);
});

test("累计用量快照不相加，重复通知归并，请求/回合用量保留明确归属", () => {
  const parser = new CodexNormalizer("synthetic");
  const counters = { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 120, reasoning_output_tokens: 20, total_tokens: 1120 };
  const usage = { type: "token_usage_record", payload: { thread_id: "synthetic", turn_id: "t1", response_id: "response-1", usage: counters, turn_token_usage: counters, thread_token_usage: counters } };
  parser.ingest(event("task_started", { turn_id: "t1" }), 1);
  parser.ingest(usage, 2); parser.ingest(usage, 3);
  const snapshot = event("token_count", { info: { total_token_usage: counters, last_token_usage: counters, model_context_window: 10000 } });
  parser.ingest(snapshot, 4); parser.ingest(snapshot, 5);
  parser.ingest(event("task_complete", { turn_id: "t1", duration_ms: 6000, time_to_first_token_ms: 500 }), 6);
  const all = parser.snapshot();
  assert.equal(all.filter(d => d.event.tokenScope === "request").length, 1);
  assert.equal(all.filter(d => d.event.title === "用量快照").length, 1);
  assert.equal(parser.getMetrics().total?.totalTokens, 1120);
  assert.equal(parser.getMetrics().lastCompletedTurn?.averageOutputTokensPerSecond, 20);
  assert.equal(parser.getMetrics().lastCompletedTurn?.timeToFirstTokenMs, 500);
  assert.equal(parser.getMetrics().contextWindow, 10000);
  assert.equal(all.find(d => d.event.tokenScope === "request")?.event.rawRefs.length, 2);
});

test("外来线程用量不能污染统计，换源新实例不沿用旧计数", () => {
  const parser = new CodexNormalizer("synthetic");
  parser.ingest({ type: "token_usage_record", payload: { thread_id: "foreign", usage: { total_tokens: 100 } } }, 1);
  assert.equal(parser.getMetrics().total, undefined);
  assert.equal(new CodexNormalizer("synthetic").getMetrics().lastCompletedTurn, undefined);
});

test("外来用量不能改变当前回合，明确请求修订保留一个事件并更新计数", () => {
  const parser = new CodexNormalizer("synthetic");
  parser.ingest(event("task_started", { turn_id: "own-turn" }), 1);
  parser.ingest({ type: "token_usage_record", payload: { thread_id: "foreign", turn_id: "foreign-turn", usage: { total_tokens: 1 } } }, 2);
  parser.ingest(response("message", { role: "assistant", content: [{ type: "output_text", text: "own" }] }), 3);
  assert.equal(parser.snapshot().find(x => x.event.kind === "assistant")?.event.turnId, "own-turn");
  for (const [line, output] of [[4, 10], [5, 20]]) parser.ingest({ type: "token_usage_record", payload: { thread_id: "synthetic", turn_id: "own-turn", response_id: "r", usage: { output_tokens: output } } }, line);
  const requests = parser.snapshot().filter(x => x.event.tokenScope === "request");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].event.tokens?.outputTokens, 20);
});

test("上下文重估不覆盖明确请求Token，旧来源快照保留来源标识", () => {
  const parser = new CodexNormalizer("synthetic");
  parser.ingest({ type: "token_usage_record", payload: { thread_id: "synthetic", turn_id: "t", response_id: "r", usage: { output_tokens: 20 }, thread_token_usage: { total_tokens: 120 } } }, 1);
  parser.ingest(event("token_count", { info: { total_token_usage: { total_tokens: 0 }, last_token_usage: { total_tokens: 5000, output_tokens: 0 }, model_context_window: 10000 } }), 2);
  assert.equal(parser.getMetrics().total?.totalTokens, 120);
  assert.equal(parser.getMetrics().lastRequest?.outputTokens, 20);
  assert.equal(parser.getMetrics().contextTokens, 5000);
  assert.equal(parser.getMetrics().lastRequestSource, "request");
  const legacy = ingest([event("token_count", { info: { last_token_usage: { total_tokens: 100 } } })]);
  assert.equal(legacy.getMetrics().lastRequestSource, "snapshot");
});

test("执行中多条提问属于同一Codex回合，工具步骤只数一次并在新回合重置", () => {
  const n = ingest([
    event("task_started", { turn_id: "a" }), event("user_message", { message: "initial" }), event("user_message", { message: "steer" }),
    response("function_call", { name: "read", call_id: "one", arguments: "{}" }), response("function_call_output", { call_id: "one", output: "ok" }),
    response("function_call", { name: "write", call_id: "two", arguments: "{}" }), event("task_complete", { turn_id: "a" }),
    event("task_started", { turn_id: "b" }), response("function_call", { name: "read", call_id: "one", arguments: "{}" }),
  ]);
  const calls = n.snapshot().filter(d => d.event.callId);
  assert.deepEqual(calls.map(d => [d.event.turnNumber, d.event.stepNumber]), [[1, 1], [1, 2], [2, 1]]);
  assert.equal(n.getMetrics().statistics?.turns, 2); assert.equal(n.getMetrics().statistics?.userMessages, 2);
  assert.equal(n.getMetrics().statistics?.toolCalls, 3);
});

test("详情有界淘汰后仍保留来源累计统计与稳定回合编号", () => {
  const n = new CodexNormalizer("synthetic", 6); let line = 0;
  for (let turn = 1; turn <= 10; turn++) {
    const id = "turn-" + turn;
    n.ingest(event("task_started", { turn_id: id }), ++line);
    n.ingest(event("user_message", { message: "question-" + turn }), ++line);
    n.ingest(response("function_call", { name: "read", call_id: "call", arguments: "{}" }), ++line);
    n.ingest(response("function_call_output", { call_id: "call", output: "ok", duration_ms: 10 }), ++line);
    n.ingest({ type: "token_usage_record", payload: { thread_id: "synthetic", turn_id: id, response_id: "r", usage: { output_tokens: 20 }, turn_token_usage: { output_tokens: 20 } } }, ++line);
    n.ingest(event("task_complete", { turn_id: id, duration_ms: 1000, time_to_first_token_ms: 200 }), ++line);
  }
  const stats = n.getMetrics().statistics!;
  assert.equal(stats.turns, 10); assert.equal(stats.userMessages, 10); assert.equal(stats.toolCalls, 10); assert.equal(stats.modelRequests, 10);
  assert.equal(stats.endedTurns, 10); assert.equal(stats.turnDurationMs, 10000); assert.equal(stats.toolDurationMs, 100);
  assert.equal(stats.averageTtftMs, 200); assert.equal(stats.averageOutputTokensPerSecond, 20);
  assert.equal(n.snapshot().length, 6); assert.deepEqual(n.snapshot().map(d => d.event.turnNumber), [9, 10, 10, 10, 10, 10]);
});

test("重复请求/完成通知只计一次，修订计时应用差额", () => {
  const n = new CodexNormalizer("synthetic");
  const usage = { type: "token_usage_record", payload: { thread_id: "synthetic", turn_id: "t", response_id: "r", usage: { output_tokens: 20 }, turn_token_usage: { output_tokens: 20 } } };
  n.ingest(usage, 1); n.ingest(usage, 2);
  n.ingest(event("task_complete", { turn_id: "t", duration_ms: 1000, time_to_first_token_ms: 100 }), 3);
  n.ingest(event("task_complete", { turn_id: "t", duration_ms: 2000, time_to_first_token_ms: 200 }), 4);
  const stats = n.getMetrics().statistics!;
  assert.equal(stats.turns, 1); assert.equal(stats.modelRequests, 1); assert.equal(stats.endedTurns, 1);
  assert.equal(stats.turnDurationMs, 2000); assert.equal(stats.averageTtftMs, 200); assert.equal(stats.averageOutputTokensPerSecond, 10);
});

test("缺少回合证据时不虚构回合编号，无调用ID的孤立返回不冒充额外步骤", () => {
  const n = ingest([response("message", { role: "user", content: [{ type: "text", text: "legacy" }] }), response("function_call_output", { id: "orphan", name: "read", output: "ok" })]);
  assert.ok(n.snapshot().every(d => d.event.turnNumber === undefined));
  assert.equal(n.getMetrics().statistics?.turns, 0); assert.equal(n.getMetrics().statistics?.toolCalls, 0);
  assert.equal(n.getMetrics().statistics?.toolDurationMs, undefined);
});


test("streaming item identity updates one message and late starts do not roll back completion", () => {
  const n = ingest([
    event("task_started", { turn_id: "t" }),
    event("item_started", { item: { type: "AgentMessage", id: "answer", text: "" } }),
    event("item_completed", { item: { type: "AgentMessage", id: "answer", text: "完整答复", phase: "final" } }),
    event("item_started", { item: { type: "AgentMessage", id: "answer", text: "完整" } }),
  ]);
  const answers = n.snapshot().filter(d => d.event.kind === "assistant");
  assert.equal(answers.length, 1); assert.equal(answers[0]!.output, "完整答复");
  assert.equal(answers[0]!.event.preview, "完整答复"); assert.equal(answers[0]!.event.status, "recorded");
  assert.equal(answers[0]!.event.sequence, 2);
  assert.deepEqual(answers[0]!.event.rawRefs.map(r => r.line), [2, 3, 4]);
  assert.equal(n.getMetrics().statistics?.agentMessages, 1);
});

test("tool pairing exposes actual call/result evidence and preserves the earliest invocation time", () => {
  const n = ingest([
    source("response_item", { type: "function_call", call_id: "a", name: "exec_command", arguments: '{"cmd":"npm test"}' }, "2026-01-01T00:00:01Z"),
    source("event_msg", { type: "exec_command_begin", call_id: "a", command: ["npm", "test"] }, "2026-01-01T00:00:02Z"),
    source("response_item", { type: "function_call_output", call_id: "a", output: "Tests passed" }, "2026-01-01T00:00:03Z"),
    response("function_call", { call_id: "b", name: "read_file", arguments: "{}" }),
    response("function_call_output", { call_id: "c", output: "orphan result" }),
  ]);
  const [paired, pending, orphan] = n.snapshot();
  assert.equal(paired!.event.timestamp, "2026-01-01T00:00:01Z");
  assert.equal(paired!.event.toolCallRecorded, true); assert.equal(paired!.event.toolResultRecorded, true);
  assert.equal(paired!.event.resultPreview, "Tests passed");
  assert.equal(pending!.event.toolCallRecorded, true); assert.equal(pending!.event.toolResultRecorded, undefined);
  assert.equal(orphan!.event.toolCallRecorded, undefined); assert.equal(orphan!.event.toolResultRecorded, true);
});
