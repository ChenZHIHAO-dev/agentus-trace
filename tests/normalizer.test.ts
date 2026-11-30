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
  assert.ok(details.some(item => item.event.title === "用量记录"));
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
      type: "event_msg", payload: { type: "token_count", info: { note: "u".repeat(180_000) } },
    }, index + 1);
  }
  const snapshot = parser.snapshot();
  assert.equal(snapshot.length, 60);
  assert.ok(Buffer.byteLength(JSON.stringify(snapshot)) <= 8 * 1024 * 1024);
  assert.ok(snapshot.some(detail => detail.metadata?.schemaOmitted === true));
  assert.ok(snapshot.some(detail => detail.metadata?.usageOmitted === true));
  assert.ok(snapshot.filter(detail => detail.metadata?.schemaOmitted || detail.metadata?.usageOmitted).every(detail => detail.event.truncated));
});
