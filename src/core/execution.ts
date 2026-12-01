import type { ExecutionDTO, ExecutionSegment, ExecutionStage, OperationKind, TraceEventDTO } from "./contracts.js";

const labels: Record<OperationKind | "message", string> = { read: "读取文件", search: "定位与检索", edit: "修改", verify: "验证", delegate: "分派任务", wait: "等待与续读", plan: "已记录计划", command: "执行命令", orchestration: "工具编排", other: "其他操作", message: "Agent说明" };
const scopeKey = (event: TraceEventDTO) => event.sessionId + ":" + event.turnId;
const waiting = (event: TraceEventDTO) => event.kind === "tool" && (event.status === "running" || event.status === "unknown" && event.operation?.invocationRecorded && !event.endTime);
const handleKey = (event: TraceEventDTO, handle: { kind: string; id: string }) => scopeKey(event) + ":" + handle.kind + ":" + handle.id;

/** 从有界事件构建阅读投影。只连接明确ID，时间上的后续关系始终单独标记。 */
export function summarizeExecution(events: TraceEventDTO[]): ExecutionDTO {
  const byId = new Map(events.map(event => [event.id, event]));
  const evidence: ExecutionDTO["evidence"] = {};
  const ref = (id: string | undefined): string | undefined => {
    const event = id ? byId.get(id) : undefined;
    if (!event) return undefined;
    evidence[event.id] = { id: event.id, sessionId: event.sessionId, turnId: event.turnId, title: event.operation?.command || (event.operation?.kind === "wait" ? event.operation.label + " · " + (event.toolName ?? "") : event.toolName || event.title), preview: event.preview.slice(0, 220), kind: event.kind, status: event.status, timestamp: event.lastRecordedAt || event.endTime || event.timestamp, turnNumber: event.turnNumber, stepNumber: event.stepNumber, inputNumber: event.inputNumber, plan: event.operation?.plan };
    return event.id;
  };
  const segments: ExecutionSegment[] = [];
  const segmentByScope = new Map<string, ExecutionSegment>();
  const segmentForEvent = new Map<string, string>();
  const files = new Map<string, ExecutionDTO["files"][number] & { lastWrite?: TraceEventDTO; lastWriteIndex?: number; }>();
  const issues: ExecutionDTO["issues"] = [];
  const failedBySignature = new Map<string, ExecutionDTO["issues"][number]>();
  const failedByTarget = new Map<string, ExecutionDTO["issues"][number]>();
  const continuations = new Map<string, TraceEventDTO>();
  const latest = events.findLast(event => event.kind === "user" || event.kind === "assistant" || event.kind === "tool" || event.boundary);
  const currentScope = latest ? scopeKey(latest) : "";
  const boundary = events.findLast(event => scopeKey(event) === currentScope && event.boundary);
  const latestInput = events.findLast(event => scopeKey(event) === currentScope && event.kind === "user");
  const latestPlan = events.findLast(event => scopeKey(event) === currentScope && event.operation?.plan?.length);

  for (const [index, event] of events.entries()) {
    const scope = scopeKey(event);
    let segment = segmentByScope.get(scope);
    if (!segment || event.kind === "user") {
      segment = { id: event.kind === "user" ? event.id : "context:" + scope, turnId: event.turnId, turnNumber: event.turnNumber, ...(event.kind === "user" ? { inputId: event.id, inputNumber: event.inputNumber } : {}), stages: [], omittedStages: 0 };
      segments.push(segment); segmentByScope.set(scope, segment);
    }
    segmentForEvent.set(event.id, segment.id);
    const operation = event.operation;
    if (operation?.plan?.length) segment.planId = event.id;
    const kind = event.kind === "assistant" ? "message" : event.kind === "tool" && operation?.kind !== "plan" ? operation?.kind ?? "other" : undefined;
    if (kind) {
      let stage: ExecutionStage | undefined = segment.stages.at(-1);
      if (!stage || stage.kind !== kind) { stage = { id: event.id, kind, label: labels[kind], eventIds: [], total: 0, failed: 0, waiting: 0 }; segment.stages.push(stage); }
      stage.total++; stage.failed += Number(event.status === "failed"); stage.waiting += Number(Boolean(waiting(event)));
      stage.eventIds.push(event.id); if (stage.eventIds.length > 6) stage.eventIds.shift();
    }
    for (const fact of operation?.artifacts ?? []) {
      const key = event.sessionId + ":" + fact.key;
      let file = files.get(key);
      if (!file) { file = { key, path: fact.path, total: 0, touches: [], validations: [] }; files.set(key, file); }
      // Map顺序保持最后触及时间，文件列表优先显示最近操作。
      files.delete(key); files.set(key, file); file.total++;
      file.touches.push({ eventId: event.id, action: fact.action, origin: fact.origin });
      if (file.touches.length > 8) file.touches.shift();
      if (fact.action !== "read") { file.lastWrite = event; file.lastWriteIndex = index; }
    }
    if (operation?.kind === "verify") for (const file of files.values()) {
      const explicit = operation.artifacts.some(target => event.sessionId + ":" + target.key === file.key);
      const subsequent = file.lastWrite && scopeKey(file.lastWrite) === scope && (file.lastWriteIndex ?? index) < index;
      if (!explicit && !subsequent) continue;
      if (!file.validations.some(value => value.eventId === event.id)) file.validations.push({ eventId: event.id, relation: explicit ? "explicit-target" : "same-turn" });
      if (file.validations.length > 5) file.validations.shift();
    }
    if (operation?.waitFor) continuations.set(handleKey(event, operation.waitFor), event);
    if (event.kind !== "tool") continue;
    // 只在同一用户输入分段内找相同请求/目标，关系为候选，不宣称修复已完成。
    const group = scope + ":" + segment.id;
    if (event.status === "failed") {
      const issue = { id: event.id, failureId: event.id };
      issues.push(issue);
      if (operation?.signature) failedBySignature.set(group + ":" + operation.signature, issue);
      if (operation?.relatedKey) failedByTarget.set(group + ":" + operation.relatedKey, issue);
    } else {
      const exact = operation?.signature ? failedBySignature.get(group + ":" + operation.signature) : undefined;
      const related = operation?.relatedKey ? failedByTarget.get(group + ":" + operation.relatedKey) : undefined;
      const issue = exact ?? related;
      if (issue && !issue.followUpId && event.id !== issue.failureId) { issue.followUpId = event.id; issue.relation = exact ? "same-command" : "related-target"; }
    }
  }
  const currentEvents = events.filter(event => scopeKey(event) === currentScope);
  const active = currentEvents.filter(event => {
    if (!waiting(event)) return false;
    const handle = event.operation?.handle;
    const continuation = handle ? continuations.get(handleKey(event, handle)) : undefined;
    return !continuation || continuation.status === "running" || continuation.status === "unknown";
  });
  const ended = boundary?.boundary && boundary.boundary !== "start";
  const activeIds = ended ? [] : active.slice(-6).map(event => event.id);
  const lastAction = currentEvents.filter(event => event.kind === "tool" || event.kind === "assistant" || event.kind === "user").reduce<TraceEventDTO | undefined>((last, event) => !last || Date.parse(event.lastRecordedAt || event.endTime || event.timestamp) >= Date.parse(last.lastRecordedAt || last.endTime || last.timestamp) ? event : last, undefined);
  const current: ExecutionDTO["current"] = { state: ended ? "ended" : activeIds.length ? "waiting" : lastAction ? "recorded" : "unavailable", turnNumber: latest?.turnNumber, activeIds, omittedActive: ended ? 0 : Math.max(0, active.length - activeIds.length), lastEventId: lastAction?.id, inputId: latestInput?.id, planId: latestPlan?.id };
  for (const id of [...activeIds, current.lastEventId, current.inputId, current.planId]) ref(id);
  // 合成视图只传有限摘要；详情点击时走原有按ID读取，不复制大工具结果。
  const keptSegments = segments.filter(segment => segment.inputId || segment.stages.length || segment.planId).slice(-24).map(segment => {
    const stages = segment.stages.slice(-12); ref(segment.inputId); ref(segment.planId);
    for (const stage of stages) for (const id of stage.eventIds) ref(id);
    return { ...segment, stages, omittedStages: Math.max(0, segment.stages.length - stages.length) };
  });
  const keptFiles = [...files.values()].slice(-60).reverse().map(({ lastWrite: _lastWrite, lastWriteIndex: _index, ...file }) => {
    for (const touch of file.touches) ref(touch.eventId);
    for (const check of file.validations) ref(check.eventId);
    return file;
  });
  const keptIssues = issues.slice(-30).reverse();
  for (const issue of keptIssues) { ref(issue.failureId); ref(issue.followUpId); }
  return { retainedEvents: events.length, current, segments: keptSegments, files: keptFiles, issues: keptIssues, evidence,
    omitted: { segments: Math.max(0, segments.filter(s => s.inputId || s.stages.length || s.planId).length - keptSegments.length), files: Math.max(0, files.size - keptFiles.length), issues: Math.max(0, issues.length - keptIssues.length) } };
}
