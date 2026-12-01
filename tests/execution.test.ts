import { DemoReader } from "../src/demo.js";
import test from "node:test";
import assert from "node:assert/strict";
import { describeOperation } from "../src/adapters/codex/activity.js";
import { summarizeExecution } from "../src/core/execution.js";
import { CodexNormalizer } from "../src/adapters/codex/normalizer.js";
import type { TraceDetailDTO, TraceEventDTO } from "../src/core/contracts.js";
const session = "synthetic";
function tool(name: string, input: unknown): TraceDetailDTO {
  return { event: { id: "e", sessionId: session, turnId: "t", kind: "tool", title: name, preview: "", timestamp: "2026-01-01T00:00:00Z", status: "succeeded", actor: "agent", toolName: name, callId: "c", rawRefs: [], sourceTypes: ["response_item:function_call"] }, input, raw: [] };
}
function parser() {
  const n = new CodexNormalizer(session); let line = 0;
  const emit = (type: string, payload: unknown) => n.ingest({ type, timestamp: new Date(1767225600000 + line * 1000).toISOString(), payload }, ++line);
  const event = (type: string, extra: object = {}) => emit("event_msg", { type, ...extra });
  const call = (id: string, name: string, input: unknown, output: unknown = "ok") => {
    emit("response_item", { type: "function_call", name, call_id: id, arguments: JSON.stringify(input) });
    emit("response_item", { type: "function_call_output", call_id: id, output });
  };
  event("task_started", { turn_id: "t" });
  return { n, emit, event, call, result: () => summarizeExecution(n.snapshot().map(d => d.event)) };
}

test("命令分类保留带空格路径、Windows工作目录以及明确的验证命令", () => {
  const read = describeOperation(tool("exec_command", { cmd: "Get-Content -LiteralPath 'src/a b.ts'", workdir: "C:\\Demo" }))!;
  assert.equal(read.kind, "read"); assert.equal(read.artifacts[0]?.path, "src/a b.ts");
  assert.equal(read.artifacts[0]?.key, "c:/demo/src/a b.ts"); assert.equal(read.artifacts[0]?.origin, "command-argument");
  assert.equal(describeOperation(tool("exec_command", { cmd: "npm run check" }))?.kind, "verify");
  assert.equal(describeOperation(tool("exec_command", { cmd: "python -m unittest discover" }))?.kind, "verify");
  assert.equal(describeOperation(tool("exec_command", { cmd: "rg -n 'needle' src/a.ts" }))?.artifacts[0]?.path, "src/a.ts");
});

test("JS编排、echo字符串和复合脚本不冒充已经执行的子命令", () => {
  const code = describeOperation(tool("exec", "await tools.exec_command({cmd:'npm test src/a.ts'});"))!;
  assert.equal(code.kind, "orchestration"); assert.deepEqual(code.artifacts, []);
  assert.equal(describeOperation(tool("exec_command", { cmd: "echo 'npm test src/a.ts'" }))?.kind, "command");
  assert.equal(describeOperation(tool("exec_command", { cmd: "echo hello; npm test" }))?.kind, "command");
  assert.deepEqual(describeOperation(tool("exec_command", { cmd: "cat $(find src)" }))?.artifacts, []);
});

test("补丁与读取关联同一路径，后续单测只声明时序关系而不宣称覆盖", () => {
  const p = parser(); p.emit("session_meta", { cwd: "/synthetic/project" });
  p.event("user_message", { message: "fix search" });
  p.call("read", "exec_command", { cmd: "cat src/a.ts" });
  p.call("patch", "apply_patch", { patch: "*** Begin Patch\n*** Update File: src/a.ts\n@@\n-a\n+b\n*** End Patch" });
  p.call("verify", "exec_command", { cmd: "npm test" }, "Process exited with code 0");
  const dto = p.result(); assert.equal(dto.files.length, 1); assert.equal(dto.files[0]?.total, 2);
  assert.deepEqual(dto.files[0]?.touches.map(t => [t.action, t.origin]), [["read", "command-argument"], ["edit", "patch"]]);
  assert.equal(dto.files[0]?.validations[0]?.relation, "same-turn");
  const kinds = dto.segments.find(s => s.inputId)?.stages.map(s => s.kind);
  assert.deepEqual(kinds, ["read", "edit", "verify"]);
});

test("明确目标验证与不同回合验证分开，不把别的回合测试算进文件覆盖", () => {
  const p = parser(); p.event("user_message", { message: "fix" });
  p.call("patch", "apply_patch", { patch: "*** Update File: tests/a.py\n@@\n-a\n+b" });
  p.call("check", "exec_command", { cmd: "pytest tests/a.py" }, "exit_code: 0");
  p.event("task_complete", { turn_id: "t" }); p.event("task_started", { turn_id: "other" });
  p.call("unrelated", "exec_command", { cmd: "npm test" });
  assert.deepEqual(p.result().files[0]?.validations.map(v => v.relation), ["explicit-target"]);
});

test("补充消息保留同一回合并产生阅读分段，保存的计划保持原状态", () => {
  const p = parser(); p.event("user_message", { message: "first" });
  p.call("plan", "update_plan", { plan: [{ step: "read", status: "completed" }, { step: "verify", status: "in_progress" }] });
  p.event("user_message", { message: "additional requirement" });
  p.call("check", "exec_command", { cmd: "npm test" });
  const dto = p.result(); const inputs = dto.segments.filter(s => s.inputId);
  assert.deepEqual(inputs.map(s => [s.turnNumber, s.inputNumber]), [[1, 1], [1, 2]]);
  assert.equal(dto.evidence[inputs[0]!.planId!]?.plan?.[1]?.status, "in_progress");
  assert.equal(dto.current.inputId, inputs[1]?.inputId);
});

test("失败后同参数重做只给候选关系，用户补充之后或跨回合不强配", () => {
  const p = parser(); p.event("user_message", { message: "fix" });
  p.call("fail", "exec_command", { cmd: "npm test" }, "Process exited with code 1");
  p.call("retry", "exec_command", { cmd: "npm test" }, "Process exited with code 0");
  let dto = p.result(); assert.equal(dto.issues[0]?.relation, "same-command");
  assert.equal(dto.evidence[dto.issues[0]!.followUpId!]?.status, "succeeded");
  p.call("fail-two", "exec_command", { cmd: "npm run build" }, "Process exited with code 1");
  p.event("user_message", { message: "a different requirement" });
  p.call("different-segment", "exec_command", { cmd: "npm run build" }, "Process exited with code 0");
  dto = p.result(); assert.equal(dto.issues[0]?.followUpId, undefined);
});

test("修改参数但目标相同显示相关后续操作，保持与同参数候选区别", () => {
  const p = parser(); p.event("user_message", { message: "fix" });
  p.call("fail", "exec_command", { cmd: "pytest -q tests/a.py" }, "exit_code: 1");
  p.call("follow", "exec_command", { cmd: "pytest -x tests/a.py" }, "exit_code: 0");
  assert.equal(p.result().issues[0]?.relation, "related-target");
});

test("当前卡片区分无返回、明确续读完成和回合结束，不把旧执行挂成永远运行", () => {
  const p = parser(); p.event("user_message", { message: "run" });
  p.emit("response_item", { type: "custom_tool_call", name: "exec", call_id: "cell", input: "synthetic orchestration" });
  p.emit("response_item", { type: "custom_tool_call_output", call_id: "cell", output: "Script running with cell ID synthetic-cell" });
  assert.equal(p.result().current.activeIds.length, 1);
  p.call("wait", "wait", { cell_id: "synthetic-cell" }, "Script completed");
  assert.equal(p.result().current.activeIds.length, 0);
  p.emit("response_item", { type: "function_call", call_id: "pending", name: "exec_command", arguments: "{\"cmd\":\"npm test\"}" });
  assert.equal(p.result().current.state, "waiting");
  p.event("task_complete", { turn_id: "t" });
  assert.equal(p.result().current.state, "ended"); assert.equal(p.result().current.activeIds.length, 0);
});

test("过程投影有界、每个可点击ID均有证据，缺详情不伪造文件或失败", () => {
  const events: TraceEventDTO[] = Array.from({ length: 80 }, (_, i) => ({ id: "e"+i, sessionId: session, turnId: "t"+i, turnNumber:i+1, kind: "user", title:"user", preview:"synthetic", timestamp:"2026-01-01T00:00:00Z", status:"recorded", actor:"user", rawRefs:[] }));
  const dto = summarizeExecution(events); assert.equal(dto.segments.length, 24); assert.equal(dto.omitted.segments, 56);
  for (const segment of dto.segments) assert.ok(dto.evidence[segment.inputId!]);
  assert.deepEqual(dto.files, []); assert.deepEqual(dto.issues, []);
});

test("规范工具生命周期中的argv或直接命令仍保留操作语义", () => {
  const argv = describeOperation(tool("exec_command", ["npm", "test"]))!;
  assert.equal(argv.kind, "verify"); assert.equal(argv.command, "npm test");
  const direct = describeOperation(tool("exec_command", "cat src/a.ts"))!;
  assert.equal(direct.kind, "read"); assert.equal(direct.artifacts[0]?.path, "src/a.ts");
});

test("演示入口也返回过程摘要，等待目标只展示实际参数", async () => {
  const reader = new DemoReader();
  const dto = await reader.readTimeline("demo-main"); assert.ok(dto.execution?.segments.length);
  assert.equal((await reader.readTimeline("demo-main", undefined, 100, 1)).execution, undefined);
  const wait = describeOperation(tool("wait", { ids: ["synthetic-child-a", "synthetic-child-b"] }));
  assert.match(wait?.label ?? "", /synthetic-child-a/);
});
