import type { ExecutionDTO, TraceStatus } from "../core/contracts.js";
import { element, action, icon, clock } from "./dom.js";

type Select = (eventId: string) => void;
const states: Record<TraceStatus, string> = { recorded: "已记录", running: "执行中", succeeded: "成功", failed: "失败", cancelled: "已取消", unknown: "返回未记录" };
const stageIcons: Record<string, string> = { read: "file", search: "search", edit: "edit", verify: "check", delegate: "lanes", wait: "clock", plan: "list", command: "terminal", orchestration: "lanes", other: "list", message: "message" };
const turn = (number: number | undefined) => number === undefined ? "未标识回合" : `第 ${number} 回合`;
function note(text: string): HTMLElement { return element("p", "at-insight-note", text); }
function empty(text: string): HTMLElement { return element("p", "at-insight-empty", text); }
function link(dto: ExecutionDTO, id: string, select: Select, title?: string): HTMLButtonElement {
  const e = dto.evidence[id]; const button = action("", () => select(id), "at-evidence-link"); button.dataset.evidenceId = id;
  button.append(icon(e?.kind === "user" ? "message" : "chevron-right"), element("span", "at-evidence-title", title || e?.title || "查看记录"));
  if (e) {
    button.append(element("span", "at-evidence-status at-status-" + e.status, states[e.status]));
    button.title = `${turn(e.turnNumber)}${e.stepNumber ? " · 工具第 " + e.stepNumber + " 步" : ""} · ${clock(e.timestamp)}\n${e.preview}`;
  }
  return button;
}
function panel(id: string, title: HTMLElement, expanded: Set<string>): { node: HTMLDetailsElement; body: HTMLDivElement } {
  const node = element("details", "at-insight-panel"); node.open = expanded.has(id);
  node.addEventListener("toggle", () => { if (node.open) expanded.add(id); else expanded.delete(id); while (expanded.size > 256) expanded.delete(expanded.values().next().value!); });
  const summary = element("summary", "at-insight-summary"); summary.append(title, icon("chevron-down"));
  const body = element("div", "at-insight-body"); node.append(summary, body); return { node, body };
}
function showPlan(dto: ExecutionDTO, id: string | undefined, select: Select): HTMLElement | undefined {
  const plan = id ? dto.evidence[id]?.plan : undefined;
  if (!id || !plan?.length) return undefined;
  const box = element("section", "at-recorded-plan"); box.append(link(dto, id, select, "已记录计划"));
  const list = element("ol");
  for (const item of plan) { const row = element("li", "at-plan-" + item.status); row.append(element("span", "at-plan-state", item.status === "completed" ? "已完成" : item.status === "in_progress" ? "进行中" : "待办"), document.createTextNode(item.step)); list.append(row); }
  box.append(list); return box;
}
export function renderCurrent(dto: ExecutionDTO | undefined, select: Select, expanded = new Set<string>()): HTMLElement {
  const box = element("section", "at-current"); box.setAttribute("aria-label", "当前执行情况");
  if (!dto) { box.append(element("span", "at-current-state", "正在读取执行情况")); return box; }
  const current = dto.current;
  const heading = element("div", "at-current-heading");
  heading.append(icon(current.state === "waiting" ? "clock" : current.state === "ended" ? "check" : "list"), element("strong", "", current.state === "waiting" ? "等待调用返回" : current.state === "ended" ? "最近回合已结束" : current.state === "recorded" ? "最近已记录操作" : "执行情况未记录"), element("span", "at-current-turn", turn(current.turnNumber)));
  box.append(heading);
  const focus = current.activeIds.at(-1) ?? current.lastEventId;
  const operation = element("div", "at-current-action"); if (focus) operation.append(link(dto, focus, select)); box.append(operation);
  const e = current.lastEventId ? dto.evidence[current.lastEventId] : undefined;
  if (e) { const age = element("span", "at-current-age"); age.dataset.timestamp = e.timestamp; age.textContent = "最后有效记录 " + clock(e.timestamp); box.append(age); }
  // 常驻一行状态，输入与完整说明放在可键盘展开的浮层；不挤占事件阅读区。
  const more = element("details", "at-current-details"); more.open = expanded.has("current-details");
  const summary = element("summary", "at-current-summary", "详情"); summary.append(icon("chevron-down")); summary.title = "最近输入与执行状态详情";
  const body = element("div", "at-current-popover");
  if (current.inputId) { const input = dto.evidence[current.inputId]; body.append(link(dto, current.inputId, select, (input?.inputNumber && input.inputNumber > 1 ? "最近补充：" : "最近输入：") + (input?.preview ?? "用户消息"))); }
  if (current.activeIds.length > 1 || current.omittedActive) body.append(note(`另有 ${Math.max(0, current.activeIds.length - 1) + current.omittedActive} 项调用未记录结束；状态以日志为准。`));
  if (e) body.append(note("最后有效记录：" + new Date(e.timestamp).toLocaleString("zh-CN")));
  body.append(note("状态来自已保存日志；没有新记录不表示Agent卡住。点击操作可查看参数和结果。"));
  more.append(summary, body); more.addEventListener("toggle", () => { if (more.open) expanded.add("current-details"); else expanded.delete("current-details"); });
  more.addEventListener("keydown", event => { if (event.key === "Escape" && more.open) { event.stopPropagation(); more.open = false; summary.focus(); } });
  box.append(more); return box;
}

function heading(title: string, dto: ExecutionDTO): HTMLElement {
  const header = element("header", "at-insight-heading"); header.append(element("h2", "", title), element("span", "", `基于最近 ${dto.retainedEvents.toLocaleString("zh-CN")} 条保留记录`)); return header;
}
export function renderTasks(dto: ExecutionDTO | undefined, select: Select, expanded: Set<string>): HTMLElement {
  const box = element("section", "at-process");
  if (!dto) { box.append(empty("过程摘要正在载入；可切换到轨迹查看已加载记录。")); return box; }
  box.append(heading("任务过程", dto), note("保留Codex回合，按用户输入分段；阶段来自已保存操作的行为分类。"));
  if (!dto.segments.length) box.append(empty("当前保留范围没有可分组的用户消息或工具操作。"));
  for (const segment of dto.segments) {
    const section = element("section", "at-process-segment");
    const label = segment.inputId ? segment.inputNumber === undefined ? "用户输入" : segment.inputNumber === 1 ? "回合首条输入" : `补充消息 ${segment.inputNumber - 1}` : "回合上下文";
    const title = element("div", "at-segment-title"); title.append(element("span", "at-input-marker", label), element("span", "", turn(segment.turnNumber))); section.append(title);
    if (segment.inputId) section.append(link(dto, segment.inputId, select, dto.evidence[segment.inputId]?.preview || "查看用户消息"));
    const plan = showPlan(dto, segment.planId, select); if (plan) section.append(plan);
    const stages = element("div", "at-process-stages");
    for (const stage of segment.stages) {
      const title = element("span", "at-stage-title"); title.append(icon(stageIcons[stage.kind] ?? "list"), element("span", "", stage.label), element("small", "", `${stage.total} 条${stage.failed ? " · " + stage.failed + " 失败" : ""}${stage.waiting ? " · " + stage.waiting + " 未结束" : ""}`));
      const { node, body } = panel("stage:" + stage.id, title, expanded); node.classList.add("at-stage", "at-stage-" + stage.kind);
      for (const id of stage.eventIds) body.append(link(dto, id, select));
      if (stage.total > stage.eventIds.length) body.append(note(`本组共 ${stage.total} 条，列出最近 ${stage.eventIds.length} 条；完整记录可在轨迹中翻阅。`));
      stages.append(node);
    }
    if (segment.omittedStages) stages.prepend(note(`更早的 ${segment.omittedStages} 个阶段已省略。`));
    section.append(stages); box.append(section);
  }
  if (dto.omitted.segments) box.prepend(note(`显示最近 ${dto.segments.length} 个输入分段，更早分段请在轨迹中翻阅。`));
  return box;
}
export function renderFiles(dto: ExecutionDTO | undefined, select: Select, expanded: Set<string>): HTMLElement {
  const box = element("section", "at-file-view");
  if (!dto) { box.append(empty("文件关联正在载入。")); return box; }
  box.append(heading("文件与验证", dto), note("路径来自保存的补丁或工具参数；这里不读取当前磁盘，不把现在的文件内容当成历史快照。"));
  if (!dto.files.length) box.append(empty("没有可确认的路径记录。JS编排中写出的路径不会被当作已执行的文件操作。"));
  const actions = { read: "读取 / 检索目标", edit: "修改目标", create: "新增目标", delete: "删除目标" };
  for (const file of dto.files) {
    const title = element("span", "at-file-title"); title.append(icon("file"), element("span", "", file.path), element("small", "", `${file.total} 次路径记录`));
    const { node, body } = panel("file:" + file.key, title, expanded);
    for (const touch of file.touches) {
      const e = dto.evidence[touch.eventId];
      body.append(element("div", "at-file-action-label", `${actions[touch.action]} · ${touch.origin === "patch" ? "补丁记录" : touch.origin === "tool-argument" ? "工具路径参数" : "命令目标参数"}`), link(dto, touch.eventId, select));
      if (touch.origin === "patch" && e?.status === "failed") body.append(note("该补丁返回失败；目标路径不表示修改已成功。"));
    }
    if (file.total > file.touches.length) body.append(note(`列出最近 ${file.touches.length} 次路径记录。`));
    body.append(element("h3", "", "关联验证"));
    if (!file.validations.length) body.append(note("当前保留记录中，未找到显式指定此路径或同回合修改之后的验证。"));
    for (const check of file.validations) body.append(note(check.relation === "explicit-target" ? "验证命令明确包含此路径；实际覆盖范围请检查结果。" : "同回合后续验证；尚不能确认覆盖此文件。"), link(dto, check.eventId, select));
    box.append(node);
  }
  if (dto.omitted.files) box.append(note(`另有 ${dto.omitted.files} 个较早路径未列出。`));
  return box;
}
export function renderIssues(dto: ExecutionDTO | undefined, select: Select): HTMLElement {
  const box = element("section", "at-issue-view");
  if (!dto) { box.append(empty("异常关联正在载入。")); return box; }
  box.append(heading("失败与后续操作", dto), note("同参数或同目标的后续操作属于候选关联；后续成功不等于整个任务已修复。"));
  if (!dto.issues.length) box.append(empty("当前保留记录没有明确返回失败的工具调用。"));
  for (const issue of dto.issues) {
    const card = element("article", "at-issue-card"); card.append(element("h3", "", "工具返回失败"), link(dto, issue.failureId, select));
    if (issue.followUpId) card.append(note(issue.relation === "same-command" ? "疑似重试：同一输入分段内，请求参数一致。" : "同一输入分段内，出现针对相同目标的后续操作。"), link(dto, issue.followUpId, select));
    else card.append(note("当前保留范围内，未找到可关联的后续操作。"));
    box.append(card);
  }
  if (dto.omitted.issues) box.append(note(`另有 ${dto.omitted.issues} 条较早失败未列出。`));
  return box;
}
