/** 前后端共享的数据合同：列表只传摘要，选中后才请求详情；此层没有 IO 或宿主依赖。 */
export type TraceKind = "user" | "assistant" | "reasoning" | "tool" | "context" | "system";
/** 最后一次有证据的记录状态，不保证对应进程此刻仍在运行。 */
export type TraceStatus = "recorded" | "running" | "succeeded" | "failed" | "cancelled" | "unknown";
/** 行号针对当前来源 generation；换源后不能用旧引用定位新文件。 */
export interface RawReference { line: number; recordType: string; }
export interface SessionSummary {
  id: string; title: string; cwd: string; model?: string; startedAt: string;
  updatedAt: string; parentId?: string; agentName?: string;
}
/** Token计数取自保存记录；缓存/推理是子集，不重复加入总数。 */
export interface TokenUsageDTO {
  inputTokens?: number; cachedInputTokens?: number; cacheWriteInputTokens?: number;
  outputTokens?: number; reasoningOutputTokens?: number; totalTokens?: number;
}
export interface TurnTimingDTO {
  turnId: string; turnNumber?: number; durationMs?: number; timeToFirstTokenMs?: number; outputTokens?: number;
  /** 含工具/等待的整轮均速，不是纯生成吞吐。 */
  averageOutputTokensPerSecond?: number;
}
/** 整段已解析来源的增量统计，独立于前端分页；缺失计时不补0。 */
export interface SessionStatisticsDTO {
  turns: number; endedTurns: number; userMessages: number; agentMessages: number;
  toolCalls: number; modelRequests: number; timedTurns: number; timedTools: number;
  turnDurationMs?: number; toolDurationMs?: number; averageTtftMs?: number; ttftTurns: number;
  /** 按有计时且有输出计数的回合加权，包含工具/等待。 */
  averageOutputTokensPerSecond?: number;
}
export interface TraceMetricsDTO {
  total?: TokenUsageDTO; lastRequest?: TokenUsageDTO; currentTurn?: TokenUsageDTO;
  statistics?: SessionStatisticsDTO;
  totalSource?: "request" | "snapshot"; lastRequestSource?: "request" | "snapshot";
  contextTokens?: number; contextWindow?: number; observedAt?: string; lastCompletedTurn?: TurnTimingDTO;
}
/** 操作分类来自工具参数/保存计划；不分析JS编排中的静态工具声明。 */
export type OperationKind = "read" | "search" | "edit" | "verify" | "delegate" | "wait" | "plan" | "command" | "orchestration" | "other";
export interface ArtifactFact {
  key: string; path: string; action: "read" | "edit" | "create" | "delete";
  origin: "patch" | "tool-argument" | "command-argument";
}
export interface PlanStep { step: string; status: "pending" | "in_progress" | "completed"; }
export interface RuntimeHandle { kind: "cell" | "terminal" | "agent"; id: string; }
export interface OperationFact {
  kind: OperationKind; label: string; command?: string; cwd?: string; artifacts: ArtifactFact[];
  plan?: PlanStep[]; signature?: string; relatedKey?: string;
  handle?: RuntimeHandle; waitFor?: RuntimeHandle; invocationRecorded?: boolean;
}
export interface ExecutionEvidence {
  id: string; sessionId: string; turnId: string; title: string; preview: string; kind: TraceKind; status: TraceStatus;
  timestamp: string; turnNumber?: number; stepNumber?: number; inputNumber?: number; plan?: PlanStep[];
}
export interface ExecutionStage { id: string; kind: OperationKind | "message"; label: string; eventIds: string[]; total: number; failed: number; waiting: number; }
export interface ExecutionSegment { id: string; turnId: string; turnNumber?: number; inputId?: string; inputNumber?: number; planId?: string; stages: ExecutionStage[]; omittedStages: number; }
export interface ExecutionFile {
  key: string; path: string; touches: Array<{ eventId: string; action: ArtifactFact["action"]; origin: ArtifactFact["origin"] }>;
  total: number; validations: Array<{ eventId: string; relation: "explicit-target" | "same-turn" }>;
}
export interface ExecutionIssue { id: string; failureId: string; followUpId?: string; relation?: "same-command" | "related-target" | "runtime"; }
/** 最近保留事件的可解释投影，和全来源Token/回合累计统计分开。引用只提供导航，不冒充因果。 */
export interface ExecutionDTO {
  retainedEvents: number;
  current: { state: "waiting" | "recorded" | "ended" | "unavailable"; turnNumber?: number; activeIds: string[]; lastEventId?: string; inputId?: string; planId?: string; omittedActive: number; };
  segments: ExecutionSegment[]; files: ExecutionFile[]; issues: ExecutionIssue[];
  evidence: Record<string, ExecutionEvidence>;
  omitted: { segments: number; files: number; issues: number };
}
export interface TraceEventDTO {
  id: string; sessionId: string; turnId: string; kind: TraceKind; title: string;
  /** 同一来源内首次出现的位置；不使用可被镜像更新的时间戳重排日志。 */
  sequence?: number;
  /** 调用和返回是否各自有记录；返回摘要不替代按需读取的完整结果。 */
  toolCallRecorded?: boolean; toolResultRecorded?: boolean; resultPreview?: string;
  /** 按完整来源中的已记录回合首次出现编号；工具步骤按同回合的明确callId编号。 */
  turnNumber?: number; stepNumber?: number; inputNumber?: number;
  boundary?: "start" | "complete" | "cancelled" | "failed"; operation?: OperationFact;
  preview: string; timestamp: string; lastRecordedAt?: string; endTime?: string; durationMs?: number;
  status: TraceStatus; actor: string; toolName?: string; callId?: string;
  childSessionIds?: string[]; truncated?: boolean; rawRefs: RawReference[];
  /** 仅携带记录中实际存在的字段；model是已保存上下文，不推断请求内容。 */
  channel?: string; model?: string; usage?: Record<string, unknown>; sourceTypes?: string[];
  tokens?: TokenUsageDTO; tokenScope?: "request" | "turn"; responseId?: string; timing?: TurnTimingDTO;
}
/** raw 是省略加密/媒体字段且受预算限制的可读投影，不是完整原始日志副本。 */
export interface TraceDetailDTO {
  event: TraceEventDTO; input?: unknown; output?: unknown; raw: unknown[];
  metadata?: Record<string, unknown>;
}
/** revision 随内容更新，generation 随换源变化；nextBefore 是当前保留窗口的页游标。 */
export interface TimelineDTO {
  session: SessionSummary; events: TraceEventDTO[]; total: number;
  hasMore: boolean; nextBefore?: number; revision: number; generation: number; diagnostics: string[]; metrics?: TraceMetricsDTO; execution?: ExecutionDTO;
}
export interface BootstrapDTO { version?: string; session?: SessionSummary; mode: "native" | "preview" | "demo"; canSelectSession: boolean; }
export interface UpdateJobDTO { id: string; version: string; state: "running" | "succeeded" | "failed"; message: string; pid?: number; }
export interface UpdateInfoDTO { job?: UpdateJobDTO; warning?: string; runningVersion: string; latestVersion: string; available: boolean; prerelease: boolean; url: string; command: string; }
/** UI 只通过此接口读数；原生 MCP 和手动 HTTP 预览各自实现，均不经模型刷新。 */
export interface TraceClient {
  bootstrap(): Promise<BootstrapDTO>;
  listSessions(): Promise<SessionSummary[]>;
  readTimeline(sessionId: string, before?: number, limit?: number, sinceRevision?: number): Promise<TimelineDTO>;
  readDetail(sessionId: string, eventId: string): Promise<TraceDetailDTO>;
  checkUpdate?(): Promise<UpdateInfoDTO>;
  startUpdate?(version: string): Promise<UpdateJobDTO>;
  updateStatus?(id: string): Promise<UpdateJobDTO>;
  /** 取消可见面板的刷新，不影响 Codex 本身执行。 */
  dispose(): void;
}
