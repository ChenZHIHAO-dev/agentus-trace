import assert from "node:assert/strict";
import test from "node:test";
import type { TraceEventDTO } from "../src/core/contracts.js";
import { actorLanes, eventSpan, filterEvents, formatDuration, mergeEventWindow, reconcileTimelineWindow, groupTurns, overviewItems, MAX_VISIBLE_EVENTS, rangeEventIds, turnWindowLabel, refreshPinnedWindow } from "../src/ui/view-model.js";

function event(id: number, patch: Partial<TraceEventDTO> = {}): TraceEventDTO {
  return { id: String(id), sessionId: "synthetic-session", turnId: "turn-1", kind: "tool", title: "读取说明文件", preview: "读取合成项目文档", timestamp: new Date(id * 1000).toISOString(), status: "recorded", actor: "agent-a", rawRefs: [], ...patch };
}

test("unknown and invalid durations remain points; adjacent records cannot supply an end", () => {
  assert.equal(eventSpan(event(1))?.end, undefined);
  assert.equal(eventSpan(event(1, { durationMs: -1 }))?.end, undefined);
  assert.equal(eventSpan(event(1, { endTime: new Date(500).toISOString() }))?.end, undefined);
  assert.equal(eventSpan(event(1, { timestamp: "missing" })), undefined);
  assert.deepEqual(eventSpan(event(1, { durationMs: 1250 })), { event: event(1, { durationMs: 1250 }), start: 1000, end: 2250, durationMs: 1250 });
  assert.equal(eventSpan(event(1, { endTime: new Date(4000).toISOString(), durationMs: 999 }))?.durationMs, 3000);
});

test("parallel work in the same actor gets separate tracks, later work reuses free space", () => {
  const lanes = actorLanes([
    event(1, { durationMs: 3000 }),
    event(2, { durationMs: 1000 }),
    event(3, { actor: "agent-b", durationMs: 500 }),
    event(4, { durationMs: 200 }),
  ]);
  assert.deepEqual(lanes.map(lane => [lane.actor, lane.tracks]), [["agent-a", 2], ["agent-b", 1]]);
  assert.deepEqual(lanes[0]!.items.map(item => [item.event.id, item.track]), [["1", 0], ["2", 1], ["4", 0]]);
});

test("event windows stay bounded in both reading directions and new snapshots replace matching IDs", () => {
  const original = Array.from({ length: 350 }, (_, i) => event(i));
  const latest = mergeEventWindow([], original, "latest");
  assert.equal(latest.length, MAX_VISIBLE_EVENTS);
  assert.equal(latest[0]?.id, "50");
  const older = mergeEventWindow(latest, Array.from({ length: 50 }, (_, i) => event(i)), "older");
  assert.equal(older.length, MAX_VISIBLE_EVENTS);
  assert.equal(older[0]?.id, "0");
  assert.equal(older.at(-1)?.id, "299");
  const replacement = mergeEventWindow([event(1)], [event(1, { status: "succeeded" })], "latest");
  assert.equal(replacement.length, 1);
  assert.equal(replacement[0]?.status, "succeeded");
});

test("search combines case-insensitive terms with the selected type", () => {
  const events = [event(1, { toolName: "Read_File", actor: "Agent A" }), event(2, { kind: "reasoning", title: "思考摘要" })];
  assert.deepEqual(filterEvents(events, "read_FILE 文档", "tool").map(item => item.id), ["1"]);
  assert.equal(filterEvents(events, "Read_File", "reasoning").length, 0);
  assert.equal(filterEvents(events, "   ", "all").length, 2);
});

test("zero duration is recorded evidence, not unknown", () => {
  assert.equal(formatDuration(0), "0 ms");
  assert.equal(formatDuration(undefined), "时长未记录");
  assert.equal(formatDuration(61000), "1 min 1 s");
});


test("append revisions refresh details without changing source; replacement discards old-cursor records", () => {
  const previous = { generation: 2, revision: 10, events: [event(1, { status: "running" })] };
  const appended = reconcileTimelineWindow(previous, { generation: 2, revision: 11, events: [event(1, { status: "succeeded" }), event(2)] }, "latest");
  assert.equal(appended.sourceChanged, false);
  assert.equal(appended.detailsChanged, true);
  assert.equal(appended.events[0]?.status, "succeeded");
  const same = reconcileTimelineWindow(previous, { generation: 2, revision: 10, events: [event(1)] }, "latest");
  assert.equal(same.detailsChanged, false);
  const replacement = reconcileTimelineWindow(previous, { generation: 3, revision: 10, events: [event(7)] }, "older");
  assert.equal(replacement.sourceChanged, true);
  assert.equal(replacement.detailsChanged, true);
  assert.deepEqual(replacement.events, []);
  const first = reconcileTimelineWindow({ revision: -1, events: [] }, { generation: 9, revision: 1, events: [event(4)] }, "latest");
  assert.equal(first.sourceChanged, false);
  assert.equal(first.events[0]?.id, "4");
});


test("turn groups preserve IDs without inventing window-local turn numbers", () => {
  const groups = groupTurns([event(1, { turnId: "" }), event(2, { turnId: "a" }), event(3, { turnId: "a" }), event(4, { turnId: "b" })]);
  assert.deepEqual(groups.map(group => [group.id, group.number, group.events.length]), [["__unscoped__", undefined, 1], ["a", undefined, 2], ["b", undefined, 1]]);
});

test("overview separates input/model/tools without assigning fake thinking durations", () => {
  const records = [event(1, { kind: "user" }), event(2, { kind: "reasoning" }), event(3, { kind: "tool", durationMs: 2000 }), event(4, { timestamp: "missing", kind: "context" })];
  const time = overviewItems(records, "time");
  assert.deepEqual(time.map(item => [item.lane, item.point]), [["input", true], ["model", true], ["tool", false]]);
  assert.equal(overviewItems(records, "call").length, 4);
  assert.ok(overviewItems(records, "turn").every(item => item.left >= 0 && item.left + item.width <= 100));
  assert.deepEqual(overviewItems([], "time"), []);
});

test("框选区间支持反向、跨三轨与时长重叠，未命中不选中", () => {
  const items = overviewItems([event(1, { kind: "user" }), event(2, { kind: "assistant" }), event(3), event(4)], "call");
  assert.deepEqual(rangeEventIds(items, 10, 55), ["1", "2", "3"]);
  assert.deepEqual(rangeEventIds(items, 55, 10), ["1", "2", "3"]);
  assert.deepEqual(rangeEventIds(items, 99, 100), []);
  assert.deepEqual(rangeEventIds(items, NaN, 10), []);
  const time = overviewItems([event(1, { durationMs: 3000 }), event(2, { kind: "user" })], "time");
  assert.deepEqual(rangeEventIds(time, 50, 60), ["1"]);
});

test("分页和筛选不把第十回合重新编号为第一回合", () => {
  const records = [event(1, { turnId: "ten", turnNumber: 10 }), event(2, { turnId: "ten", turnNumber: 10 }), event(3, { turnId: "eleven", turnNumber: 11 })];
  assert.deepEqual(groupTurns(records.slice(1)).map(g => g.number), [10, 11]);
  assert.equal(turnWindowLabel(records), "当前窗口 · 第 10–11 回合");
  assert.equal(turnWindowLabel(records.slice(-1)), "当前窗口 · 第 11 回合");
  assert.equal(turnWindowLabel([event(1)]), "当前窗口 · 回合标识未记录");
});

test("固定阅读位置仍原位更新并追加连续新行，不跨未知缺口，也不挤掉旧行", () => {
  const original = [event(1), event(2)];
  const updated = refreshPinnedWindow(original, [event(2, { status: "succeeded" }), event(3)]);
  assert.deepEqual(updated.map(e => e.id), ["1", "2", "3"]); assert.equal(updated[1].status, "succeeded");
  assert.deepEqual(refreshPinnedWindow(original, [event(100)]).map(e => e.id), ["1", "2"]);
  const full = Array.from({ length: MAX_VISIBLE_EVENTS }, (_, i) => event(i));
  assert.deepEqual(refreshPinnedWindow(full, [event(MAX_VISIBLE_EVENTS - 1), event(MAX_VISIBLE_EVENTS)]).map(e => e.id), full.map(e => e.id));
});
