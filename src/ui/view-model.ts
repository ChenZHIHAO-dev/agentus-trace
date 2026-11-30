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

/** 文件替换与普通追加分开处理：旧游标页不能并入一个新来源。 */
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
