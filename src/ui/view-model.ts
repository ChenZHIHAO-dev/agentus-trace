import type { TraceEventDTO, TraceKind } from "../core/contracts.js";

export const MAX_VISIBLE_EVENTS = 300;
export type KindFilter = TraceKind | "all";
export interface EventSpan {
  event: TraceEventDTO;
  start: number;
  end?: number;
  durationMs?: number;
}
export interface ActorLane { actor: string; items: Array<EventSpan & { track: number }>; tracks: number; }

/** 只从明确的结束时间或时长得到区间，绝不把相邻事件的间隔当作思考时间。 */
export function eventSpan(event: TraceEventDTO): EventSpan | undefined {
  const start = Date.parse(event.timestamp);
  if (!Number.isFinite(start)) return undefined;
  const recordedEnd = event.endTime ? Date.parse(event.endTime) : NaN;
  if (Number.isFinite(recordedEnd) && recordedEnd >= start) {
    return { event, start, end: recordedEnd, durationMs: recordedEnd - start };
  }
  if (typeof event.durationMs === "number" && Number.isFinite(event.durationMs) && event.durationMs >= 0) {
    return { event, start, end: start + event.durationMs, durationMs: event.durationMs };
  }
  return { event, start };
}

export function filterEvents(events: TraceEventDTO[], query: string, kind: KindFilter): TraceEventDTO[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return events.filter(event => {
    if (kind !== "all" && event.kind !== kind) return false;
    const haystack = [event.title, event.preview, event.actor, event.toolName, event.callId, event.turnId].join("\n").toLocaleLowerCase();
    return terms.every(term => haystack.includes(term));
  });
}

/** 同一ID以新快照为准；加载早期记录时保留窗口前端，跟随时保留后端。 */
export function mergeEventWindow(current: TraceEventDTO[], incoming: TraceEventDTO[], edge: "older" | "latest"): TraceEventDTO[] {
  const byId = new Map(current.map(event => [event.id, event]));
  for (const event of incoming) byId.set(event.id, event);
  const events = [...byId.values()].sort((a, b) => {
    const aTime = Date.parse(a.timestamp), bTime = Date.parse(b.timestamp);
    return Number.isFinite(aTime) && Number.isFinite(bTime) ? aTime - bTime : 0;
  });
  return edge === "older" ? events.slice(0, MAX_VISIBLE_EVENTS) : events.slice(-MAX_VISIBLE_EVENTS);
}

/** 按已有 actor 分泳道，为重叠区间分配子轨；不据此推断父子关系或补造时长。 */
export function actorLanes(events: TraceEventDTO[]): ActorLane[] {
  const lanes = new Map<string, ActorLane>();
  const ends = new Map<string, number[]>();
  const spans = events.map(eventSpan).filter((span): span is EventSpan => Boolean(span)).sort((a, b) => a.start - b.start);
  for (const span of spans) {
    const actor = span.event.actor || "未标记参与者";
    let lane = lanes.get(actor);
    if (!lane) { lane = { actor, items: [], tracks: 1 }; lanes.set(actor, lane); ends.set(actor, []); }
    const occupied = ends.get(actor)!;
    let track = occupied.findIndex(end => end <= span.start);
    if (track < 0) track = occupied.length;
    occupied[track] = span.end ?? span.start;
    lane.tracks = Math.max(lane.tracks, track + 1);
    lane.items.push({ ...span, track });
  }
  return [...lanes.values()];
}

export function formatDuration(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value < 0) return "时长未记录";
  if (value < 1000) return `${Math.round(value)} ms`;
  if (value < 60000) return `${(value / 1000).toFixed(value < 10000 ? 1 : 0)} s`;
  const minutes = Math.floor(value / 60000), seconds = Math.round(value % 60000 / 1000);
  return seconds === 60 ? `${minutes + 1} min` : `${minutes} min ${seconds} s`;
}

/** 换源时丢弃旧页和旧详情；同源 revision 更新只需让可能变化的详情重新读取。 */
export function reconcileTimelineWindow(
  current: { generation?: number; revision: number; events: TraceEventDTO[] },
  incoming: { generation: number; revision: number; events: TraceEventDTO[] },
  edge: "older" | "latest",
): { sourceChanged: boolean; detailsChanged: boolean; events: TraceEventDTO[] } {
  const sourceChanged = current.generation !== undefined && current.generation !== incoming.generation;
  return {
    sourceChanged,
    detailsChanged: sourceChanged || current.revision !== incoming.revision,
    events: sourceChanged ? [] : mergeEventWindow(edge === "older" ? current.events : [], incoming.events, edge),
  };
}


export type OverviewLayout = "time" | "turn" | "call";
export interface TurnGroup { id: string; number?: number; events: TraceEventDTO[]; }

/** 只采用服务端完整来源的稳定序号；缺少回合边界时保持未标识。 */
export function groupTurns(events: TraceEventDTO[]): TurnGroup[] {
  const groups = new Map<string, TurnGroup>();
  for (const event of events) {
    const id = event.turnId || "__unscoped__";
    let group = groups.get(id);
    if (!group) { group = { id, number: event.turnNumber, events: [] }; groups.set(id, group); }
    group.number ??= event.turnNumber;
    group.events.push(event);
  }
  return [...groups.values()];
}

/** 三轨是输入/模型/工具的阅读分类；不同位置投影始终引用同一事件身份。 */
export interface OverviewItem {
  event: TraceEventDTO; lane: "input" | "model" | "tool";
  left: number; width: number; point: boolean;
}

/** 时间只来自已记录起止；轮次/调用是位置索引，不伪装成运行时长。 */
export function overviewItems(events: TraceEventDTO[], layout: OverviewLayout): OverviewItem[] {
  const spans = events.map(eventSpan).filter((span): span is EventSpan => Boolean(span));
  const start = Math.min(...spans.map(span => span.start));
  const end = Math.max(...spans.map(span => span.end ?? span.start));
  const range = Math.max(1, end - start);
  const groups = groupTurns(events);
  const turns = new Map(groups.map((group, index) => [group.id, index]));
  return events.flatMap((event, index) => {
    const lane = event.kind === "tool" ? "tool" : event.kind === "assistant" || event.kind === "reasoning" ? "model" : "input";
    if (layout === "time") {
      const span = eventSpan(event);
      if (!span) return [];
      const left = (span.start - start) / range * 98;
      const point = span.end === undefined || span.end === span.start;
      return [{ event, lane, left, width: point ? 0 : (span.end! - span.start) / range * 98, point } as OverviewItem];
    }
    if (layout === "call") return [{ event, lane, left: index / Math.max(events.length, 1) * 100, width: 90 / Math.max(events.length, 1), point: false } as OverviewItem];
    const turn = turns.get(event.turnId || "__unscoped__")!;
    const group = groups[turn]!;
    const within = group.events.findIndex(item => item.id === event.id);
    return [{ event, lane, left: (turn + within / group.events.length) / groups.length * 100, width: 90 / groups.length / group.events.length, point: false } as OverviewItem];
  });
}

/** 水平区间相交；反向拖拽、点和已知区间使用同一投影。 */
export function rangeEventIds(items: OverviewItem[], from: number, to: number): string[] {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const left = Math.max(0, Math.min(from, to)), right = Math.min(100, Math.max(from, to));
  return items.filter(item => item.left <= right && item.left + item.width >= left).map(item => item.event.id);
}

/** 概览只投影当前加载窗口，不能把窗口内两组误报为整段聊天两回合。 */
export function turnWindowLabel(events: TraceEventDTO[]): string {
  const numbers = [...new Set(events.flatMap(event => event.turnNumber === undefined ? [] : [event.turnNumber]))].sort((a, b) => a - b);
  if (!numbers.length) return "当前窗口 · 回合标识未记录";
  return "当前窗口 · " + (numbers.length === 1 ? `第 ${numbers[0]} 回合` : `第 ${numbers[0]}–${numbers.at(-1)} 回合`);
}

/** 固定阅读位置仍更新行并接收连续新尾部；窗口断开或满额时保留旧位置，由新增提示导航。 */
export function refreshPinnedWindow(current: TraceEventDTO[], incoming: TraceEventDTO[]): TraceEventDTO[] {
  const updates = new Map(incoming.map(event => [event.id, event]));
  const result = current.map(event => updates.get(event.id) ?? event);
  const anchor = incoming.findIndex(event => event.id === current.at(-1)?.id);
  const seen = new Set(result.map(event => event.id));
  if (anchor >= 0) for (const event of incoming.slice(anchor + 1)) if (!seen.has(event.id)) { result.push(event); seen.add(event.id); }
  return result.slice(0, MAX_VISIBLE_EVENTS);
}
