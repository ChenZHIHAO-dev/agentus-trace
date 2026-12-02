import { describeOperation } from "./adapters/codex/activity.js";
import { summarizeExecution } from "./core/execution.js";
import { TraceStatistics } from "./core/statistics.js";
import type { SessionSummary, TimelineDTO, TraceDetailDTO, TraceEventDTO, TraceKind, TraceStatus, TraceMetricsDTO } from "./core/contracts.js";

const base = Date.parse("2026-11-30T06:32:00Z");
const session: SessionSummary = {
  id: "demo-main", title: "修复搜索框的重复请求", cwd: "示例项目 / atlas-notes",
  model: "合成演示", startedAt: new Date(base).toISOString(), updatedAt: new Date(base + 18000).toISOString(),
};
function step(index: number, kind: TraceKind, title: string, preview: string, start: number, duration?: number,
  options: Partial<TraceEventDTO> = {}, input?: unknown, output?: unknown): TraceDetailDTO {
  return {
    event: { id: "demo-" + index, sessionId: session.id, turnId: "demo-turn", turnNumber: 1, inputNumber: kind === "user" ? 1 : undefined, kind, title, preview,
      timestamp: new Date(base + start).toISOString(), endTime: duration === undefined ? undefined : new Date(base + start + duration).toISOString(),
      durationMs: duration, status: "recorded", actor: "主 Agent", rawRefs: [{ line: index + 1, recordType: "synthetic" }], ...options },
    input, output, raw: [{ type: "synthetic_demo", note: "此数据由项目人工构造，不是真实会话。", index }],
  };
}
const totalTokens = { inputTokens: 51000, cachedInputTokens: 42000, outputTokens: 2800, reasoningOutputTokens: 620, totalTokens: 53800 };
const lastTokens = { inputTokens: 26000, cachedInputTokens: 22000, outputTokens: 2500, reasoningOutputTokens: 500, totalTokens: 28500 };
const timing = { turnId: "demo-turn", turnNumber: 1, durationMs: 14000, timeToFirstTokenMs: 800, outputTokens: 2800, averageOutputTokensPerSecond: 200 };
const metrics: TraceMetricsDTO = { totalSource: "request", lastRequestSource: "request", total: totalTokens, lastRequest: lastTokens, currentTurn: totalTokens, contextTokens: 28500, contextWindow: 128000, lastCompletedTurn: timing };
const details: TraceDetailDTO[] = [
  step(1, "user", "用户提问", "搜索框会发送两次相同请求。请找出原因、修复，并运行相关测试。", 0),
  step(2, "assistant", "Agent", "我会先定位请求触发点，同时让子任务检查现有测试。", 800),
  step(3, "tool", "搜索请求触发点", 'rg -n "fetchResults|useEffect" src/', 1800, 480,
    { status: "succeeded", toolName: "exec_command", callId: "demo-search" },
    { cmd: 'rg -n "fetchResults|useEffect" src/' }, "src/search.ts:18: useEffect(fetchResults, [query])"),
  step(4, "tool", "启动测试子任务", "检查搜索组件测试，确认是否覆盖重复请求。", 2000, 120,
    { status: "succeeded", toolName: "spawn_agent", callId: "demo-spawn", childSessionIds: ["demo-worker"] },
    { task: "检查搜索组件测试" }, { agent_id: "demo-worker" }),
  step(5, "tool", "读取组件实现", "读取 src/search.ts 与输入事件处理。", 2500, 850,
    { status: "succeeded", toolName: "exec_command", callId: "demo-read" },
    { cmd: "查看 src/search.ts" }, "onChange 和 effect 都调用了 fetchResults。"),
  step(6, "tool", "运行搜索组件测试", "npm test -- search", 2800, 3900,
    { actor: "测试子 Agent", status: "failed", toolName: "exec_command", callId: "demo-test", sessionId: "demo-worker" },
    { cmd: "npm test -- search" }, "FAIL 搜索输入只触发一次请求\nExpected: 1\nReceived: 2\nexit_code: 1"),
  step(7, "reasoning", "公开推理摘要", "输入处理与 effect 重复触发相同请求。保留一个触发入口，并增加重复请求测试。", 3900),
  step(8, "tool", "修复请求触发点", "src/search.ts  ·  删除重复调用", 5200, 700,
    { status: "succeeded", toolName: "apply_patch", callId: "demo-patch" },
    "*** Begin Patch\n*** Update File: src/search.ts\n@@\n-  onChange={(value) => { setQuery(value); fetchResults(value); }}\n+  onChange={(value) => setQuery(value)}\n*** End Patch",
    "Success. Updated src/search.ts"),
  step(9, "assistant", "子任务回报", "新增测试已能复现重复请求，修复前失败。", 7100, undefined, { actor: "测试子 Agent", sessionId: "demo-worker" }),
  step(10, "tool", "重新运行验证", "npm test -- search", 8200, 3600,
    { status: "succeeded", toolName: "exec_command", callId: "demo-verify" },
    { cmd: "npm test -- search" }, "PASS 搜索输入只触发一次请求\nTests: 6 passed\nexit_code: 0"),
  step(11, "tool", "检查文件修改", "git diff --check", 8500, 420,
    { status: "succeeded", toolName: "exec_command", callId: "demo-diff" },
    { cmd: "git diff --check" }, "exit_code: 0"),
  step(13, "context", "模型请求用量", "输入25000，输出300", 1200, undefined, { tokens: { inputTokens: 25000, cachedInputTokens: 20000, outputTokens: 300, reasoningOutputTokens: 120, totalTokens: 25300 }, tokenScope: "request", responseId: "synthetic-response-1" }),
  step(14, "context", "模型请求用量", "输入26000，输出2500", 12500, undefined, { tokens: lastTokens, tokenScope: "request", responseId: "synthetic-response-2" }),
  step(15, "system", "回合结束", "合成回合，含工具和等待的平均输出速率200 tok/s", 14000, undefined, { tokens: totalTokens, tokenScope: "turn", timing, boundary: "complete" }),
  step(12, "assistant", "Agent 回答", "已删除重复请求入口，6 项相关测试通过。修改集中在搜索组件和对应测试。", 13000),
 ].sort((a, b) => Date.parse(a.event.timestamp) - Date.parse(b.event.timestamp));

const demoStatistics = new TraceStatistics(); demoStatistics.registerTurn();
const demoSteps = new Map<string, number>();
for (const [index, detail] of details.entries()) {
  detail.event.sequence = index + 1;
  if (detail.event.kind === "tool") {
    detail.event.toolCallRecorded = detail.input !== undefined;
    detail.event.toolResultRecorded = detail.output !== undefined;
    if (detail.output !== undefined) detail.event.resultPreview = (typeof detail.output === "string" ? detail.output : JSON.stringify(detail.output)).replace(/\s+/g, " ").slice(0, 300);
  }
  if (detail.event.callId) { const step = (demoSteps.get(detail.event.sessionId) ?? 0) + 1; demoSteps.set(detail.event.sessionId, step); detail.event.stepNumber = step; }
  detail.event.operation = describeOperation(detail, session.cwd);
  demoStatistics.updateEvent(detail.event);
}
demoStatistics.completeTurn(timing); metrics.statistics = demoStatistics.snapshot();

/** 演示数据与真实日志完全分开，截图和公开测试只使用合成记录。 */
export class DemoReader {
  async listSessions(): Promise<SessionSummary[]> { return [session]; }
  async readTimeline(id: string, before?: number, limit = 100, sinceRevision?: number): Promise<TimelineDTO> {
    if (id !== session.id && id !== "demo-worker") throw new Error("演示会话不存在。");
    const events = details.filter(item => id === session.id || item.event.sessionId === id).map(item => item.event);
    const end = Math.min(before ?? events.length, events.length);
    const start = Math.max(0, end - limit);
    return { session: id === session.id ? session : { ...session, id, title: "测试子任务", parentId: session.id },
      events: events.slice(start, end), total: events.length, hasMore: start > 0, nextBefore: start > 0 ? start : undefined,
      revision: 1, generation: 1, execution: sinceRevision === 1 ? undefined : summarizeExecution(events), metrics: id === session.id ? metrics : undefined, diagnostics: ["合成演示数据；不会读取电脑上的真实会话。"] };
  }
  async readDetail(_id: string, eventId: string): Promise<TraceDetailDTO> {
    const detail = details.find(item => item.event.id === eventId);
    if (!detail) throw new Error("步骤不存在。");
    return detail;
  }
  async isRelatedTo(rootId: string, id: string): Promise<boolean> { return rootId === "demo-main" && id === "demo-worker"; }
  dispose(): void {}
}
