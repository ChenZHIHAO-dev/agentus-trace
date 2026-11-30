/** 前后端共享 DTO。原始记录留在 DAO，列表只传摘要，展开后才读取详情。 */
export type TraceKind = "user" | "assistant" | "reasoning" | "tool" | "context" | "system";
export type TraceStatus = "recorded" | "running" | "succeeded" | "failed" | "cancelled" | "unknown";
export interface RawReference { line: number; recordType: string; }
export interface SessionSummary {
  id: string; title: string; cwd: string; model?: string; startedAt: string;
  updatedAt: string; parentId?: string; agentName?: string;
}
export interface TraceEventDTO {
  id: string; sessionId: string; turnId: string; kind: TraceKind; title: string;
  preview: string; timestamp: string; endTime?: string; durationMs?: number;
  status: TraceStatus; actor: string; toolName?: string; callId?: string;
  childSessionIds?: string[]; truncated?: boolean; rawRefs: RawReference[];
  /** 仅携带记录中实际存在的字段；model是已保存上下文，不推断请求内容。 */
  channel?: string; model?: string; usage?: Record<string, unknown>; sourceTypes?: string[];
}
export interface TraceDetailDTO {
  event: TraceEventDTO; input?: unknown; output?: unknown; raw: unknown[];
  metadata?: Record<string, unknown>;
}
export interface TimelineDTO {
  session: SessionSummary; events: TraceEventDTO[]; total: number;
  hasMore: boolean; nextBefore?: number; revision: number; generation: number; diagnostics: string[];
}
export interface BootstrapDTO { session?: SessionSummary; mode: "native" | "preview" | "demo"; canSelectSession: boolean; }
export interface TraceClient {
  bootstrap(): Promise<BootstrapDTO>;
  listSessions(): Promise<SessionSummary[]>;
  readTimeline(sessionId: string, before?: number, limit?: number): Promise<TimelineDTO>;
  readDetail(sessionId: string, eventId: string): Promise<TraceDetailDTO>;
  /** 取消可见面板的刷新，不影响 Codex 本身执行。 */
  dispose(): void;
}
