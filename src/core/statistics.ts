import type { SessionStatisticsDTO, TraceEventDTO, TurnTimingDTO } from "./contracts.js";

export interface EventContribution { user: number; agent: number; tool: number; request: number; toolMs?: number; }
function toolDuration(event: TraceEventDTO): number | undefined {
  if (event.kind !== "tool" || !event.callId) return undefined;
  if (event.durationMs !== undefined && Number.isFinite(event.durationMs) && event.durationMs >= 0) return event.durationMs;
  const start = Date.parse(event.timestamp), end = Date.parse(event.endTime ?? "");
  return Number.isFinite(start) && Number.isFinite(end) && end >= start ? end - start : undefined;
}
/** 只保留常数大小的累加器；每个仍保留的事件携带上次贡献，镜像和状态更新只应用差额。 */
export class TraceStatistics {
  private turns = 0; private ended = 0;
  private users = 0; private agents = 0; private tools = 0; private requests = 0;
  private turnMs = 0; private timedTurns = 0; private toolMs = 0; private timedTools = 0;
  private ttftMs = 0; private ttftTurns = 0; private output = 0; private outputMs = 0;
  registerTurn(): number { return ++this.turns; }
  updateEvent(event: TraceEventDTO, previous?: EventContribution): EventContribution {
    const next: EventContribution = { user: Number(event.kind === "user"), agent: Number(event.kind === "assistant"), tool: Number(event.kind === "tool" && Boolean(event.callId)), request: Number(event.tokenScope === "request"), toolMs: toolDuration(event) };
    this.users += next.user - (previous?.user ?? 0); this.agents += next.agent - (previous?.agent ?? 0);
    this.tools += next.tool - (previous?.tool ?? 0); this.requests += next.request - (previous?.request ?? 0);
    this.toolMs += (next.toolMs ?? 0) - (previous?.toolMs ?? 0);
    this.timedTools += Number(next.toolMs !== undefined) - Number(previous?.toolMs !== undefined);
    return next;
  }
  completeTurn(next: TurnTimingDTO, previous?: TurnTimingDTO): void {
    if (!previous) this.ended++;
    const apply = (value: TurnTimingDTO, factor: number) => {
      if (value.durationMs !== undefined) { this.turnMs += value.durationMs * factor; this.timedTurns += factor; }
      if (value.timeToFirstTokenMs !== undefined) { this.ttftMs += value.timeToFirstTokenMs * factor; this.ttftTurns += factor; }
      if (value.durationMs !== undefined && value.durationMs > 0 && value.outputTokens !== undefined) {
        this.output += value.outputTokens * factor; this.outputMs += value.durationMs * factor;
      }
    };
    if (previous) apply(previous, -1); apply(next, 1);
  }
  snapshot(): SessionStatisticsDTO {
    return { turns: this.turns, endedTurns: this.ended, userMessages: this.users, agentMessages: this.agents,
      toolCalls: this.tools, modelRequests: this.requests, timedTurns: this.timedTurns, timedTools: this.timedTools,
      turnDurationMs: this.timedTurns ? this.turnMs : undefined, toolDurationMs: this.timedTools ? this.toolMs : undefined,
      averageTtftMs: this.ttftTurns ? this.ttftMs / this.ttftTurns : undefined, ttftTurns: this.ttftTurns,
      averageOutputTokensPerSecond: this.outputMs > 0 ? this.output / (this.outputMs / 1000) : undefined };
  }
}
