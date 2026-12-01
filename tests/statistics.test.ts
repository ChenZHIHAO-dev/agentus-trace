import test from "node:test";
import assert from "node:assert/strict";
import { TraceStatistics } from "../src/core/statistics.js";
import type { TraceEventDTO } from "../src/core/contracts.js";

test("重叠工具按累计用时展示，更新返回与明确时长不会重复累计", () => {
  const stats = new TraceStatistics();
  const event = { kind: "tool", callId: "a", timestamp: "2026-01-01T00:00:00Z", endTime: "2026-01-01T00:00:02Z" } as TraceEventDTO;
  let previous = stats.updateEvent(event);
  previous = stats.updateEvent({ ...event, durationMs: 1000 }, previous);
  stats.updateEvent({ ...event, callId: "b" });
  assert.equal(stats.snapshot().toolCalls, 2); assert.equal(stats.snapshot().toolDurationMs, 3000); assert.equal(stats.snapshot().timedTools, 2);
});
test("回合均速按总输出与总时长加权，缺字段回合不污染均值", () => {
  const stats = new TraceStatistics();
  stats.completeTurn({ turnId: "a", durationMs: 1000, outputTokens: 100, timeToFirstTokenMs: 200 });
  stats.completeTurn({ turnId: "b", durationMs: 9000, outputTokens: 90, timeToFirstTokenMs: 800 });
  stats.completeTurn({ turnId: "unknown" });
  assert.equal(stats.snapshot().averageOutputTokensPerSecond, 19); assert.equal(stats.snapshot().averageTtftMs, 500);
  assert.equal(stats.snapshot().timedTurns, 2); assert.equal(stats.snapshot().endedTurns, 3);
});
