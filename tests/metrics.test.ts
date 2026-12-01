import test from "node:test";
import assert from "node:assert/strict";
import { tokenUsage, turnTiming, selectedRequestTokens, percent } from "../src/core/metrics.js";
import type { TraceEventDTO } from "../src/core/contracts.js";

test("Token子集不叠加、0合法、无效数字不补0", () => {
  assert.deepEqual(tokenUsage({ input_tokens: 0, output_tokens: 10, reasoning_output_tokens: 4, cached_input_tokens: -1, total_tokens: NaN }), { inputTokens: 0, outputTokens: 10, reasoningOutputTokens: 4 });
  assert.equal(tokenUsage({}), undefined);
  assert.equal(percent(400, 1000), "40.0%");
  assert.equal(percent(undefined, 1000), "未记录");
  assert.equal(percent(100, 0), "未记录");
});
test("仅计算有完整回合证据的均速，不能伪装为纯生成吞吐", () => {
  assert.equal(turnTiming("t", 2000, 500, 100).averageOutputTokensPerSecond, 50);
  assert.equal(turnTiming("t", 0, 0, 100).averageOutputTokensPerSecond, undefined);
  assert.equal(turnTiming("t", 2000, 500).averageOutputTokensPerSecond, undefined);
});
test("框选请求只计一次，快照与整轮不重复计数，不跨轮误合并", () => {
  const base = { sessionId: "s", turnId: "t", tokenScope: "request", responseId: "r", tokens: { inputTokens: 100, outputTokens: 20, totalTokens: 120 } };
  const events = [base, base, { ...base, tokenScope: "turn" }, { ...base, turnId: "other" }] as TraceEventDTO[];
  assert.deepEqual(selectedRequestTokens(events), { requests: 2, usage: { inputTokens: 200, outputTokens: 40, totalTokens: 240 } });
});
