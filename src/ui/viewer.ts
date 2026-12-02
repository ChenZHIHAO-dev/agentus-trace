import { renderTrace } from "./trace-view.js";
import { VERSION } from "../core/version.js";
import logoSvg from "../../assets/logo.svg";
import { renderCurrent, renderTasks, renderFiles, renderIssues } from "./execution-view.js";
import { element, action, icon, clock, contextRing } from "./dom.js";
import type { UpdateJobDTO, BootstrapDTO, SessionSummary, TraceClient, TraceDetailDTO, TraceEventDTO, TraceKind, TraceMetricsDTO, TokenUsageDTO, ExecutionDTO } from "../core/contracts.js";
import { actorLanes, eventSpan, filterEvents, formatDuration, reconcileTimelineWindow, groupTurns, overviewItems, MAX_VISIBLE_EVENTS, rangeEventIds, turnWindowLabel, refreshPinnedWindow, turnScope } from "./view-model.js";
import { formatTokens, percent, selectedRequestTokens } from "../core/metrics.js";
import type { KindFilter, OverviewLayout } from "./view-model.js";

interface ReadingState {
  session: SessionSummary;
  events: TraceEventDTO[];
  total: number;
  newRecords: number; newRecordGap: boolean; latestTailId?: string;
  revision: number;
  generation?: number;
  detailVersion: number;
  hasMore: boolean;
  nextBefore?: number;
  diagnostics: string[];
  collapsed: Set<string>;
  traceGroups: Map<string, boolean>;
  layout: OverviewLayout;
  overviewZoom: number; overviewScroll: number;
  tab: string;
  query: string;
  filter: KindFilter;
  view: "ledger" | "parallel" | "tasks" | "files" | "issues";
  // follow 控制是否自动滚到末尾；paused 控制是否继续读数，二者独立。
  follow: boolean;
  paused: boolean;
  scrollTop: number;
  loaded: boolean;
  observedAt?: number;
  selectedId?: string;
  range?: { ids: string[]; from: number; to: number; layout: OverviewLayout };
  metrics?: TraceMetricsDTO; execution?: ExecutionDTO; evidenceEvent?: TraceEventDTO; activityExpanded: Set<string>;
}

const KIND_LABELS: Record<TraceKind, string> = {
  user: "用户", assistant: "Agent", reasoning: "推理摘要", tool: "工具", context: "上下文", system: "系统",
};
const STATUS_LABELS: Record<TraceEventDTO["status"], string> = {
  recorded: "已记录", running: "执行中", succeeded: "成功", failed: "失败", cancelled: "已取消", unknown: "状态未知",
};
const DETAIL_LIMIT = 4;
const TEXT_LIMIT = 50000;

function stringify(value: unknown): string {
  if (typeof value === "string") return value;
  try { return JSON.stringify(value, null, 2) ?? String(value); } catch { return "此记录无法序列化。"; }
}
function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }

/** 挂载只读视图。所有来源访问通过 TraceClient；面板本身不会调用模型或接管会话。 */
export function mountTraceViewer(root: HTMLElement, client: TraceClient): () => void {
  let bootstrap: BootstrapDTO | undefined;
  let disposed = false;
  // epoch 隔离聊天切换，generation 隔离换源，detailVersion 隔离同源更新后的旧详情。
  let epoch = 0;
  let activeId = "";
  let rootId = "";
  const explicitChildren = new Set<string>();
  let sessions: SessionSummary[] = [];
  let programmaticScroll = false;
  const states = new Map<string, ReadingState>();
  const timelinePending = new Set<number>();
  const detailPending = new Map<string, number>();
  let detailSerial = 0;
  const details = new Map<string, TraceDetailDTO>();
  const detailVersions = new Map<string, number>();
  const detailErrors = new Map<string, string>();
  let overviewDrag: { pointerId: number; start: number; end: number; x: number; moved: boolean; epoch: number; clickedId?: string; items: ReturnType<typeof overviewItems>; previous?: ReadingState["range"] } | undefined;
  let suppressOverviewClick = false;
  let updateTimer: ReturnType<typeof setTimeout> | undefined;
  let availableVersion: string | undefined;
  let updateInstalled = false;
  let updateBusy = false;
  let updateChecked = false;
  let activeUpdateId: string | undefined;
  let dismissedUpdateNotice = "";
  let noticeKey = "";
  let queryTimer: ReturnType<typeof setTimeout> | undefined;

  root.classList.add("at-root");
  const shell = element("main", "at-shell");
  const header = element("header", "at-header");
  const identity = element("div", "at-identity");
  const title = element("h1", "at-title", "Agent 执行轨迹");
  const chatTitle = element("span", "at-chat-title", "正在绑定当前聊天…");
  const logo = element("img", "at-brand-mark"); logo.src = "data:image/svg+xml," + encodeURIComponent(logoSvg); logo.alt = ""; logo.width = logo.height = 23;
  identity.append(logo, title, chatTitle);
  const controls = element("div", "at-controls");
  const followButton = action("暂停刷新", toggleFollow, "at-button at-follow");
  const latestButton = action("回到最新", goLatest, "at-button at-latest");
  const sessionSelect = element("select", "at-session-select");
  sessionSelect.setAttribute("aria-label", "手动选择本地会话");
  sessionSelect.hidden = true;
  sessionSelect.addEventListener("change", () => { rootId = sessionSelect.value; explicitChildren.clear(); activate(rootId); });
  const backButton = action("返回主聊天", () => activate(rootId), "at-button at-back"); backButton.prepend(icon("chevron-left")); backButton.hidden = true;
  controls.append(backButton, sessionSelect, followButton, latestButton);
  header.append(identity, controls);

  const source = element("div", "at-source");
  const sourceLabel = element("span", "at-source-label", "等待宿主提供当前聊天身份");
  const sourceId = action("", () => { if (activeId) void copy(activeId, sourceId); }, "at-source-id");
  sourceId.title = "复制所查看聊天的完整 ID";
  source.append(sourceLabel, sourceId);
  const versionLabel = element("div", "at-update-version", "面板 v" + VERSION);
  const updateResult = element("p", "at-update-result", "版本信息"); updateResult.setAttribute("role", "status");
  const updateCommand = element("code", "at-update-command"); updateCommand.hidden = true;
  const copyUpdate = action("复制更新命令", () => { void copy(updateCommand.textContent ?? "", copyUpdate); }, "at-button"); copyUpdate.hidden = true;
  const checkUpdate = action("检查更新", () => { void checkUpdates(); }, "at-button");
  const installUpdate = action("更新", () => { void installLatest(); }, "at-button at-install-update"); installUpdate.hidden = true;
  const updateButton = action("", () => { binding.open = !binding.open; if (binding.open && !availableVersion && !updateInstalled && !updateBusy) void checkUpdates(); }, "at-icon-button at-update-button");
  updateButton.append(icon("update")); updateButton.title = "版本与更新"; updateButton.setAttribute("aria-label", "版本与更新"); controls.append(updateButton);
  const updateGuide = element("p", "at-update-guide"); updateGuide.hidden = true;
  const releases = element("a", "at-button", "浏览器下载插件包"); releases.href = "https://github.com/ChenZHIHAO-dev/agentus-trace/releases"; releases.target = "_blank"; releases.rel = "noopener noreferrer";
  const advanced = element("details", "at-update-advanced"); advanced.append(element("summary", "", "终端备用方式"), element("p", "at-update-result", "此命令更新插件运行副本，不修改开发源码。"), updateCommand, copyUpdate);
  source.append(versionLabel, checkUpdate, updateResult, installUpdate, updateGuide, releases, advanced);
  const updateNotice = element("div", "at-update-notice"); updateNotice.hidden = true; updateNotice.setAttribute("role", "status");
  const updateNoticeText = element("span");
  const noticeAction = action("查看", () => { binding.open = true; }, "at-toolbar-button");
  const dismissNotice = action("稍后", () => { dismissedUpdateNotice = noticeKey; updateNotice.hidden = true; }, "at-toolbar-button");
  updateNotice.append(updateNoticeText, noticeAction, dismissNotice);
  function notifyUpdate(kind: string, text: string): void {
    noticeKey = kind + ":" + text; updateNotice.dataset.state = kind;
    if (updateNoticeText.textContent !== text) updateNoticeText.textContent = text;
    updateNotice.hidden = dismissedUpdateNotice === noticeKey;
    noticeAction.textContent = kind === "installed" ? "查看重开步骤" : kind === "available" ? "查看更新" : "查看详情";
  }
  function applyJob(result: UpdateJobDTO): void {
    updateResult.textContent = result.message;
    activeUpdateId = result.state === "running" ? result.id : undefined;
    updateBusy = result.state === "running"; updateInstalled = result.state === "succeeded";
    checkUpdate.disabled = updateBusy; installUpdate.disabled = updateBusy;
    installUpdate.textContent = updateBusy ? "正在更新…" : "重试更新";
    installUpdate.hidden = updateInstalled;
    updateButton.setAttribute("aria-busy", String(updateBusy));
    updateButton.classList.toggle("is-available", !updateInstalled && Boolean(availableVersion));
    updateGuide.hidden = !updateInstalled;
    if (updateInstalled) {
      const text = `v${result.version}已安装，待重新载入；当前面板仍是v${VERSION}。`;
      updateButton.title = text; updateButton.setAttribute("aria-label", text);
      updateGuide.textContent = "待其他任务结束 → 完整退出Codex → 等旧进程结束再打开 → 核对面板/服务版本。不会自动重启桌面。";
      notifyUpdate("installed", text);
    } else notifyUpdate(updateBusy ? "updating" : "error", updateBusy ? result.message : "更新未完成：" + result.message);
  }
  async function pollUpdate(id: string): Promise<void> {
    clearTimeout(updateTimer); updateTimer = undefined;
    if (disposed || document.hidden || !client.updateStatus) return;
    try {
      const result = await client.updateStatus(id); if (disposed) return;
      applyJob(result);
      if (result.state === "running") updateTimer = setTimeout(() => { void pollUpdate(id); }, 1500);
    } catch (error) {
      if (disposed) return;
      // 状态读取失败不等于后台安装失败，也不能让用户重复启动更新。
      updateResult.textContent = "暂时无法读取更新状态：" + message(error) + " 后台任务可能仍在继续。";
      notifyUpdate("error", "更新状态暂不可用，请查看详情；不要重复启动安装。");
      updateTimer = setTimeout(() => { void pollUpdate(id); }, 5000);
    }
  }
  async function installLatest(): Promise<void> {
    if (updateBusy || !availableVersion || !client.startUpdate || !client.updateStatus) return;
    updateBusy = true; installUpdate.disabled = checkUpdate.disabled = true;
    updateResult.textContent = "正在启动后台更新程序…";
    notifyUpdate("updating", "正在启动后台更新程序…");
    try {
      const job = await client.startUpdate(availableVersion); if (disposed) return;
      applyJob(job); if (job.state === "running") await pollUpdate(job.id);
    } catch (error) {
      if (disposed) return;
      updateBusy = false; installUpdate.disabled = checkUpdate.disabled = false;
      updateResult.textContent = "启动更新未完成：" + message(error);
      notifyUpdate("error", updateResult.textContent);
    }
  }
  async function checkUpdates(): Promise<void> {
    if (updateBusy || checkUpdate.disabled) return;
    if (!client.checkUpdate) { updateResult.textContent = "当前入口不支持检查更新，可使用浏览器下载。"; return; }
    updateChecked = true;
    checkUpdate.disabled = true; checkUpdate.textContent = "正在检查…";
    updateResult.textContent = "正在检查发布版本…"; updateButton.setAttribute("aria-busy", "true");
    try {
      const info = await client.checkUpdate(); if (disposed) return;
      versionLabel.textContent = `面板 v${VERSION} · 服务 v${info.runningVersion}`;
      availableVersion = info.available ? info.latestVersion : undefined;
      updateCommand.textContent = info.command; updateCommand.hidden = copyUpdate.hidden = false;
      updateInstalled = false; updateGuide.hidden = true;
      if (info.job) {
        applyJob(info.job);
        if (info.job.state === "running") await pollUpdate(info.job.id);
        return;
      }
      updateButton.classList.toggle("is-available", info.available);
      updateButton.title = info.available ? `有新版本 v${info.latestVersion}，点击查看更新` : info.warning ? "暂不能确认最新版本" : `已是最新版本 v${info.runningVersion}`;
      updateButton.setAttribute("aria-label", updateButton.title);
      installUpdate.hidden = !info.available || !client.startUpdate; installUpdate.disabled = false;
      installUpdate.textContent = "更新到 v" + info.latestVersion;
      updateResult.textContent = info.available ? `发现 v${info.latestVersion}${info.prerelease ? "（预发布）" : ""}，点击下方按钮自动下载并安装。` : info.warning ? "暂不能确认已是最新：" + info.warning : `已是最新版本 v${info.runningVersion}。`;
      if (info.available || info.warning) notifyUpdate(info.available ? "available" : "error", info.available ? `有新版本 v${info.latestVersion}，可点击更新。` : updateResult.textContent);
      else updateNotice.hidden = true;
    } catch (error) {
      if (disposed) return;
      availableVersion = undefined; installUpdate.hidden = true; updateButton.classList.remove("is-available");
      updateButton.title = "检查更新失败，点击重试"; updateButton.setAttribute("aria-label", updateButton.title);
      updateResult.textContent = message(error); notifyUpdate("error", "检查更新失败，未确认最新版本。点击查看详情。");
    } finally {
      if (!disposed) { checkUpdate.disabled = updateBusy; checkUpdate.textContent = "检查更新"; updateButton.setAttribute("aria-busy", String(updateBusy)); }
    }
  }
  // 聊天来源移入页头按需展开，保留身份说明和完整ID复制能力。
  const binding = element("details", "at-binding");
  const bindingSummary = element("summary", "at-binding-summary"); bindingSummary.title = "聊天来源、版本与更新";
  const bindingBadge = element("span", "at-binding-label", "等待绑定");
  bindingSummary.append(bindingBadge, icon("chevron-down")); binding.append(bindingSummary, source); controls.prepend(binding);
  binding.addEventListener("keydown", event => { if (event.key === "Escape" && binding.open) { event.stopPropagation(); binding.open = false; bindingSummary.focus(); } });
  const toolbar = element("div", "at-toolbar");
  const layouts = element("div", "at-layouts");
  layouts.setAttribute("role", "group");
  layouts.setAttribute("aria-label", "概览排列方式");
  const layoutButtons = new Map<OverviewLayout, HTMLButtonElement>();
  for (const [value, label, shape] of [["time", "时间", "clock"], ["turn", "回合", "columns"], ["call", "记录", "list"]] as const) {
    const button = action(label, () => { const state = current(); if (state) { state.layout = value; state.overviewZoom = 1; state.overviewScroll = 0; state.range = undefined; renderContent(); updateChrome(); } }, "at-toolbar-button");
    button.prepend(icon(shape)); layouts.append(button); layoutButtons.set(value, button);
  }
  const viewButton = action("参与者", () => { const state = current(); if (state) { state.view = state.view === "parallel" ? "ledger" : "parallel"; renderContent(); } }, "at-toolbar-button at-view-button");
  viewButton.prepend(icon("lanes"));
  const navigation = element("nav", "at-view-nav"); navigation.setAttribute("aria-label", "执行信息视图");
  const viewButtons = new Map<ReadingState["view"], HTMLButtonElement>();
  for (const [value, label, shape] of [["tasks", "过程", "list"], ["ledger", "轨迹", "clock"], ["files", "文件", "file"], ["issues", "异常", "alert"]] as const) {
    const button = action(label, () => { const state = current(); if (!state) return; state.view = value; state.range = undefined; state.follow = true; state.scrollTop = 0; renderContent(); }, "at-toolbar-button at-view-tab");
    button.prepend(icon(shape)); viewButtons.set(value, button); navigation.append(button);
  }
  navigation.append(viewButton);
  const currentHost = element("div", "at-current-host");
  const foldButton = action("折叠回合", () => {
    const state = current(); if (!state) return;
    const turns = groupTurns(state.events);
    const all = turns.every(turn => state.collapsed.has(turn.scopeId));
    state.collapsed = all ? new Set() : new Set(turns.map(turn => turn.scopeId));
    renderContent();
  }, "at-toolbar-button at-fold-button");
  foldButton.prepend(icon("fold"));
  const searchWrap = element("label", "at-search"); searchWrap.append(icon("search"));
  const search = element("input");
  search.type = "search"; search.placeholder = "搜索已加载记录";
  search.setAttribute("aria-label", "搜索当前已加载的记录");
  search.addEventListener("input", () => {
    if (queryTimer) clearTimeout(queryTimer);
    queryTimer = setTimeout(() => { const state = current(); if (state) { state.query = search.value; state.follow = false; state.scrollTop = 0; renderContent(); } }, 120);
  });
  searchWrap.append(search);
  const filter = element("select", "at-filter"); filter.setAttribute("aria-label", "筛选记录类型");
  for (const [value, label] of [["all", "全部类型"], ...Object.entries(KIND_LABELS)]) {
    const option = element("option", "", label); option.value = value; filter.append(option);
  }
  filter.addEventListener("change", () => { const state = current(); if (state) { state.filter = filter.value as KindFilter; state.follow = false; state.scrollTop = 0; renderContent(); } });
  toolbar.append(layouts, foldButton, searchWrap, filter);
  const overview = element("section", "at-overview"); overview.setAttribute("aria-label", "输入、模型、工具轨迹概览");
  overview.tabIndex = 0;
  overview.addEventListener("pointerdown", startRange);
  overview.addEventListener("pointermove", moveRange);
  overview.addEventListener("pointerup", finishRange);
  overview.addEventListener("pointercancel", cancelRange);
  overview.addEventListener("lostpointercapture", cancelRange);
  root.addEventListener("keydown", onRangeKey);
  const banner = element("div", "at-banner"); banner.hidden = true; banner.setAttribute("role", "status");
  const status = element("div", "at-statusbar");
  const statusText = element("span", "at-status-text"), statusTime = element("span", "at-status-time");
  const newRecordsButton = action("", goLatest, "at-toolbar-button at-new-records"); newRecordsButton.hidden = true;
  status.append(statusText, newRecordsButton, statusTime);
  const workspace = element("div", "at-workspace");
  const viewport = element("div", "at-viewport"); viewport.setAttribute("aria-label", "会话执行记录"); viewport.tabIndex = 0;
  const content = element("div", "at-content"); viewport.append(content);
  viewport.addEventListener("scroll", onScroll, { passive: true });
  const inspector = element("aside", "at-inspector"); inspector.hidden = true; inspector.setAttribute("aria-label", "所选记录详情");
  inspector.addEventListener("keydown", event => { if (event.key === "Escape") closeInspector(); });
  workspace.append(viewport, inspector);
  const footer = element("footer", "at-footer");
  footer.append(element("span", "", "只读本地记录"), element("span", "", "按Codex回合分组 · 执行中补充提问可属于同一回合"));
  const metricsPanel = element("div", "at-stats-bar"); metricsPanel.setAttribute("aria-label", "会话统计与Token用量");
  // 原生details支持点击和键盘展开；内容按需显示，不占据常驻阅读空间。
  const cards = ["会话统计", "Token用量", "上下文用量"].map(label => {
    const node = element("details", "at-stat-card"); node.setAttribute("name", "trace-statistics");
    const summary = element("summary", "at-stat-summary", label), body = element("div", "at-stat-body");
    node.append(summary, body); metricsPanel.append(node); return { node, summary, body };
  });
  const [sessionStats, tokenStats, contextStats] = cards;
  function positionStatistics(): void {
    const bounds = shell.getBoundingClientRect();
    for (const card of cards) {
      if (!card.node.open) continue;
      const anchor = card.summary.getBoundingClientRect();
      const width = card.body.getBoundingClientRect().width;
      const left = Math.max(bounds.left + 8, Math.min(anchor.left, Math.min(innerWidth, bounds.right) - width - 8));
      card.body.style.left = `${left - card.node.getBoundingClientRect().left}px`;
      card.body.style.maxHeight = `${Math.max(60, Math.min(480, anchor.top - 12))}px`;
    }
  }
  for (const card of cards) card.node.addEventListener("toggle", positionStatistics);
  const statsResize = new ResizeObserver(positionStatistics); statsResize.observe(root); statsResize.observe(metricsPanel);
  const tools = element("div", "at-tools"); tools.append(navigation, toolbar);
  const bottom = element("div", "at-bottom"); bottom.append(metricsPanel, footer);
  footer.title = "只读本地记录；按Codex回合分组，执行中补充提问可属于同一回合";
  shell.append(header, updateNotice, currentHost, tools, overview, banner, status, workspace, bottom);
  root.replaceChildren(shell);
  // 仅管理顶层浮层；JSON/过程中的嵌套details不受外部点击影响。
  function closeOutside(event: Event): void {
    const target = event.target;
    if (!(target instanceof Node)) return;
    for (const card of cards) if (!card.node.contains(target)) card.node.open = false;
    if (!binding.contains(target) && !updateButton.contains(target)) binding.open = false;
    for (const node of root.querySelectorAll<HTMLDetailsElement>(".at-current-details")) if (!node.contains(target)) node.open = false;
  }
  function closePopovers(): void {
    for (const card of cards) card.node.open = false;
    binding.open = false;
    for (const node of root.querySelectorAll<HTMLDetailsElement>(".at-current-details")) node.open = false;
  }
  document.addEventListener("pointerdown", closeOutside, true);
  document.addEventListener("focusin", closeOutside);
  window.addEventListener("blur", closePopovers);

  function current(): ReadingState | undefined { return states.get(activeId); }
  function key(sessionId: string, eventId: string): string { return JSON.stringify([sessionId, eventId]); }
  function showError(text: string): void { banner.textContent = text; banner.hidden = false; }
  function clearError(): void { banner.hidden = true; banner.textContent = ""; }
  function invalidateSessionDetails(id: string): void {
    const belongsToSession = (cacheKey: string): boolean => (JSON.parse(cacheKey) as [string, string])[0] === id;
    for (const cacheKey of details.keys()) if (belongsToSession(cacheKey)) { details.delete(cacheKey); detailVersions.delete(cacheKey); }
    for (const cacheKey of detailErrors.keys()) if (belongsToSession(cacheKey)) detailErrors.delete(cacheKey);
    // 移除旧请求登记；调用方递增 epoch/detailVersion 撤销写回资格，并非注销 MCP 令牌。
    for (const cacheKey of detailPending.keys()) if (belongsToSession(cacheKey)) detailPending.delete(cacheKey);
  }

  function updateChrome(): void {
    const state = current();
    chatTitle.textContent = state?.session.title || "执行轨迹";
    chatTitle.title = `${state?.session.cwd || ""}\n${state?.session.title || ""}`;
    source.dataset.mode = bootstrap?.mode || "pending";
    bindingBadge.textContent = bootstrap?.mode === "demo" ? "合成演示" : bootstrap?.mode === "preview" ? "手动预览" : state ? "已绑定" : "等待绑定";
    sourceLabel.textContent = bootstrap?.mode === "demo" ? "固定合成示例，未读取或监视你的聊天" : bootstrap?.mode === "preview" ? "手动选择记录，不会跟随 Codex 当前聊天" : state ? "已绑定当前聊天" : "等待宿主提供当前聊天身份";
    const viewingChild = Boolean(rootId && activeId !== rootId);
    if (viewingChild) sourceLabel.textContent = bootstrap?.mode === "native" ? `主聊天已绑定（${rootId.slice(0, 8)}），正在查看关联子 Agent` : bootstrap?.mode === "demo" ? "固定合成示例中的子 Agent，未监视真实聊天" : "手动记录的关联子 Agent，不会跟随 Codex 当前聊天";
    backButton.hidden = !viewingChild;
    sourceId.textContent = state ? state.session.id : "";
    sourceId.title = `复制所查看聊天的完整 ID：${activeId}${viewingChild ? "\n主聊天 ID：" + rootId : ""}`;
    sourceId.hidden = !state;
    followButton.replaceChildren(icon(state?.paused ? "play" : "pause"), document.createTextNode(state?.paused ? "继续刷新" : "暂停刷新"));
    latestButton.replaceChildren(icon("latest"), document.createTextNode("回到最新"));
    followButton.title = state?.paused ? "继续刷新" : "暂停刷新"; latestButton.title = "回到最新";
    followButton.setAttribute("aria-pressed", String(state ? !state.paused : false));
    followButton.disabled = latestButton.disabled = search.disabled = filter.disabled = !state;
    viewButton.setAttribute("aria-pressed", String(state?.view === "parallel"));
    for (const [view, button] of viewButtons) button.setAttribute("aria-pressed", String(state?.view === view));
    const traceView = state?.view === "ledger" || state?.view === "parallel";
    toolbar.hidden = overview.hidden = !traceView;
    searchWrap.hidden = filter.hidden = !traceView; foldButton.hidden = state?.view !== "ledger";
    const age = currentHost.querySelector<HTMLElement>(".at-current-age");
    if (age?.dataset.timestamp) {
      const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(age.dataset.timestamp)) / 1000));
      age.textContent = `最后有效记录 ${clock(age.dataset.timestamp)} · ${Number.isFinite(seconds) ? seconds < 60 ? seconds + "秒前" : Math.floor(seconds / 60) + "分钟前" : "时间未记录"}`;
    }
    for (const [layout, button] of layoutButtons) button.setAttribute("aria-pressed", String(state?.layout === layout));
    const visible = state ? filterEvents(state.events, state.query, state.filter).length : 0;
    statusText.replaceChildren(element("span", `at-live-label${state && !state.paused && !document.hidden ? " is-live" : ""}`, document.hidden ? "已隐藏，停止刷新" : state?.paused ? "已暂停刷新" : state?.follow ? "跟随新记录" : "已连接"), element("span", "", state ? traceView ? `${visible} / ${state.total} 条` : `${state.execution?.retainedEvents ?? state.total} 条保留记录` : "尚未载入记录"));
    if (state?.session.model) statusText.append(element("span", "at-model-label", state.session.model));
    newRecordsButton.hidden = !state || !state.newRecords && !state.newRecordGap || state.follow;
    newRecordsButton.textContent = state?.newRecordGap ? "有新记录 · 回到最新" : `新增 ${state?.newRecords ?? 0} 条 · 回到最新`;
    statusTime.title = "最近同步时间";
    statusTime.textContent = state?.observedAt ? `读取于 ${clock(state.observedAt)}` : "";
    viewport.setAttribute("aria-busy", String(timelinePending.has(epoch)));
    const earlier = content.querySelector<HTMLButtonElement>(".at-earlier"); if (earlier) earlier.disabled = timelinePending.has(epoch);
    renderMetrics();
    const turns = state ? groupTurns(state.events) : [];
    foldButton.lastChild!.textContent = turns.length && turns.every(turn => state?.collapsed.has(turn.scopeId)) ? "展开回合" : "折叠回合";
  }

  function onScroll(): void {
    const state = current();
    if (!state) return;
    state.scrollTop = viewport.scrollTop;
    if (!programmaticScroll && state.follow && viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop > 100) {
      state.follow = false;
      updateChrome();
    }
  }
  function moveScroll(top: number): void {
    programmaticScroll = true;
    viewport.scrollTop = top;
    if (current()) current()!.scrollTop = viewport.scrollTop;
    requestAnimationFrame(() => { programmaticScroll = false; });
  }
  function toggleFollow(): void {
    const state = current();
    if (!state) return;
    state.paused = !state.paused;
    updateChrome();
    if (!state.paused) void loadTimeline("latest", true);
  }
  function goLatest(): void {
    const state = current();
    if (!state) return;
    state.follow = true;
    state.newRecords = 0; state.newRecordGap = false;
    state.paused = false;
    updateChrome();
    moveScroll(viewport.scrollHeight);
    void loadTimeline("latest", true);
  }

  // 这里只控制导航与每聊天阅读状态；明确子会话仍须由服务端验证祖先链。
  function activate(id: string): void {
    binding.open = false;
    if (!bootstrap || (!bootstrap.canSelectSession && id !== rootId && !explicitChildren.has(id))) return;
    if (queryTimer) clearTimeout(queryTimer);
    if (current()) current()!.scrollTop = viewport.scrollTop;
    const session = sessions.find(item => item.id === id) ?? (bootstrap.session?.id === id ? bootstrap.session : undefined)
      ?? (explicitChildren.has(id) ? { id, title: "关联子 Agent", cwd: "", startedAt: "", updatedAt: "" } : undefined);
    if (!session) return;
    epoch++;
    activeId = id;
    if (!sessions.some(session => session.id === id)) sessions.push(session);
    let state = states.get(id);
    if (!state) {
      state = { session, events: [], total: 0, newRecords: 0, newRecordGap: false, revision: -1, detailVersion: 0, hasMore: false, diagnostics: [], collapsed: new Set(), traceGroups: new Map(), layout: "call", overviewZoom: 1, overviewScroll: 0, tab: "overview", query: "", filter: "all", view: "ledger", activityExpanded: new Set(), follow: true, paused: false, scrollTop: 0, loaded: false };
      states.set(id, state);
    } else { states.delete(id); states.set(id, state); }
    // 阅读状态与详情都使用有界缓存，避免打开大量历史聊天后常驻增长。
    while (states.size > 4) states.delete(states.keys().next().value!);
    search.value = state.query;
    filter.value = state.filter;
    sessionSelect.value = id;
    clearError();
    renderContent();
    if (!state.loaded || !state.paused) void loadTimeline("latest", true);
    else ensureDetails();
  }

  async function loadTimeline(edge: "latest" | "older", explicit = false): Promise<void> {
    const state = current();
    if (disposed || !state || overviewDrag || document.hidden || (!explicit && state.paused) || timelinePending.has(epoch)) return;
    // 捕获发起请求时的聊天版本；切换后的迟到响应不能写入另一聊天。
    const token = epoch, id = activeId;
    timelinePending.add(token);
    updateChrome();
    try {
      const data = await client.readTimeline(id, edge === "older" ? state.nextBefore : undefined, edge === "older" ? 80 : 100, state.revision);
      if (disposed || token !== epoch || document.hidden || overviewDrag) return;
      if (data.session.id !== id) throw new Error("返回记录与当前聊天不匹配，已停止展示。");
      const transition = reconcileTimelineWindow(state, data, edge);
      if (transition.sourceChanged) {
        epoch++;
        state.generation = data.generation;
        state.revision = -1;
        state.detailVersion++;
        state.events = [];
        state.loaded = false;
        state.total = 0; state.newRecords = 0; state.newRecordGap = false; state.latestTailId = undefined;
        state.hasMore = false;
        state.nextBefore = undefined;
        state.diagnostics = [];
        state.collapsed.clear(); state.traceGroups.clear();
        state.selectedId = undefined;
        state.range = undefined;
        state.metrics = undefined; state.execution = undefined; state.evidenceEvent = undefined; state.activityExpanded.clear();
        state.scrollTop = 0;
        invalidateSessionDetails(id);
        renderContent();
        // 刚收到的可能是旧游标对应的页；换源后一律重新请求最新窗口。
        void loadTimeline("latest", true);
        return;
      }
      const changed = edge === "older" || explicit || !state.loaded || data.revision !== state.revision;
      // 新版本保留已显示详情；同一项只保留一个请求，避免持续追加时反复清空/饿死慢请求。
      if (transition.detailsChanged) {
        state.detailVersion++;
        for (const cacheKey of detailErrors.keys()) if ((JSON.parse(cacheKey) as string[])[0] === id) detailErrors.delete(cacheKey);
      }
      if (explicit && state.selectedId) { const cacheKey = key(id, state.selectedId); detailErrors.delete(cacheKey); detailVersions.delete(cacheKey); }
      if (edge === "latest") {
        const tail = data.events.at(-1)?.id;
        if (!state.follow && state.loaded && tail && tail !== state.latestTailId) {
          const anchor = data.events.findIndex(event => event.id === state.latestTailId);
          if (anchor >= 0) state.newRecords += data.events.length - anchor - 1;
          else state.newRecordGap = true; // 跨出窗口或总量已达保留上限时，不猜新增条数。
        } else if (state.follow) { state.newRecords = 0; state.newRecordGap = false; }
        state.latestTailId = tail;
      }
      state.generation = data.generation;
      state.session = data.session;
      state.metrics = data.metrics;
      if (data.execution) state.execution = data.execution;
      state.total = data.total;
      state.observedAt = Date.now();
      clearError();
      if (changed) {
        // 观察详情或阅读旧窗口时仅原位更新，不让实时刷新带走当前阅读位置。
        if (edge === "older" || state.follow || !state.loaded) {
          state.events = transition.events;
          state.hasMore = data.hasMore;
          state.nextBefore = data.nextBefore;
        } else {
          state.events = refreshPinnedWindow(state.events, data.events);
        }
        if (state.range) {
          state.range.ids = state.range.ids.filter(id => state.events.some(event => event.id === id));
          if (!state.range.ids.length) state.range = undefined;
        }
        state.revision = data.revision;
        state.diagnostics = data.diagnostics;
        state.loaded = true;
        renderContent(edge === "older");
      }
    } catch (error) {
      if (!disposed && token === epoch) showError(`读取失败：${message(error)}。可点击“回到最新”重试。`);
    } finally {
      timelinePending.delete(token);
      if (!disposed && token === epoch) updateChrome();
    }
  }

  function rate(value: number | undefined): string { return value === undefined ? "未记录" : value.toFixed(2) + " tok/s"; }
  function usageFacts(title: string, usage: TokenUsageDTO | undefined): HTMLElement {
    const box = element("section", "at-token-facts"); box.append(element("h3", "", title));
    const list = element("dl", "at-facts");
    for (const [label, value] of [["输入", usage?.inputTokens], ["缓存读取（输入子集）", usage?.cachedInputTokens], ["缓存写入（输入子集）", usage?.cacheWriteInputTokens], ["输出", usage?.outputTokens], ["推理（输出子集）", usage?.reasoningOutputTokens], ["总计", usage?.totalTokens]] as const) list.append(element("dt", "", label), element("dd", "", formatTokens(value)));
    box.append(list); return box;
  }
  function statFacts(pairs: Array<[string, string]>): HTMLElement {
    const facts = element("dl", "at-facts");
    for (const [label, value] of pairs) facts.append(element("dt", "", label), element("dd", "", value));
    return facts;
  }
  function exactTokens(value: number | undefined): string { return value === undefined ? "未记录" : value.toLocaleString("zh-CN") + " tok"; }
  function renderMetrics(): void {
    const m = current()?.metrics, stats = m?.statistics, t = m?.lastCompletedTurn;
    const count = (value: number | undefined) => value === undefined ? "未记录" : value.toLocaleString("zh-CN");
    const label = (card: typeof sessionStats, shape: string, text: string, name: string) => {
      card!.summary.replaceChildren(icon(shape), element("span", "", text)); card!.summary.setAttribute("aria-label", name + "：" + text);
    };
    label(sessionStats, "gauge", (stats?.turns ? count(stats.turns) + " 回合" : "回合未记录") + " · " + count(stats?.modelRequests) + " 次请求 · " + rate(stats?.averageOutputTokensPerSecond) + "（回合）", "会话统计");
    label(tokenStats, "tokens", formatTokens(m?.total?.totalTokens) + " tok · 缓存 " + percent(m?.total?.cachedInputTokens, m?.total?.inputTokens), "Token用量");
    label(contextStats, "context", "上下文 " + percent(m?.contextTokens, m?.contextWindow), "上下文用量");
    contextStats!.summary.firstChild?.replaceWith(contextRing(m?.contextTokens, m?.contextWindow));
    sessionStats!.body.replaceChildren(element("h3", "", "会话统计 · 整段已解析记录"), statFacts([
      ["Codex回合", stats?.turns ? count(stats.turns) : "未记录"], ["已结束回合", count(stats?.endedTurns)],
      ["用户消息", count(stats?.userMessages)], ["Agent消息", count(stats?.agentMessages)],
      ["工具调用 / 步骤", count(stats?.toolCalls)], ["明确模型请求", count(stats?.modelRequests)],
      ["回合累计用时", formatDuration(stats?.turnDurationMs)], ["工具累计用时（含重叠）", formatDuration(stats?.toolDurationMs)],
      ["首Token平均延迟（回合）", formatDuration(stats?.averageTtftMs)], ["回合输出均速", rate(stats?.averageOutputTokensPerSecond)], ["纯生成吞吐 TPS", "未记录"],
    ]), element("p", "at-note", "按Codex已记录的回合边界编号，同回合可包含多条补充提问和多次模型请求。一个明确工具调用计一步，调用和返回只计一次。统计独立于分页；仅覆盖这份已解析来源。"),
    element("p", "at-note", "计时覆盖：" + count(stats?.timedTurns) + " 个回合、" + count(stats?.timedTools) + " 次工具、" + count(stats?.ttftTurns) + " 个首Token记录。回合均速按已知输出/耗时加权，含工具与等待；未知耗时不补0。"));
    const input = m?.total?.inputTokens, cached = m?.total?.cachedInputTokens;
    const uncached = input !== undefined && cached !== undefined && input >= cached ? input - cached : undefined;
    tokenStats!.body.replaceChildren(element("h3", "", "Token用量 · " + exactTokens(m?.total?.totalTokens)), statFacts([
      ["缓存命中", percent(cached, input)], ["未命中缓存输入", exactTokens(uncached)], ["缓存读取（输入子集）", exactTokens(cached)],
      ["缓存写入（输入子集）", exactTokens(m?.total?.cacheWriteInputTokens)], ["输入总计", exactTokens(input)], ["输出", exactTokens(m?.total?.outputTokens)], ["推理（输出子集）", exactTokens(m?.total?.reasoningOutputTokens)],
    ]), usageFacts(m?.lastRequestSource === "request" ? "最近明确请求" : "最近用量快照", m?.lastRequest),
    element("p", "at-note", "会话累计取最新已保存快照，不累加历史快照。缓存和推理Token是子集，不重复加入总数。"));
    contextStats!.body.replaceChildren(element("h3", "", "上下文已用 " + percent(m?.contextTokens, m?.contextWindow)), statFacts([
      ["已用 / 容量", exactTokens(m?.contextTokens) + " / " + exactTokens(m?.contextWindow)], ["最近完成回合", t?.turnNumber === undefined ? "未记录" : "第 " + count(t.turnNumber) + " 回合"],
      ["回合耗时", formatDuration(t?.durationMs)], ["首Token延迟（回合）", formatDuration(t?.timeToFirstTokenMs)], ["回合输出均速", rate(t?.averageOutputTokensPerSecond)],
    ]), element("p", "at-note", "来自最近上下文快照。系统提示词、工具定义与消息各占多少Token，普通日志未提供拆分，保持未记录。"));
    if (m?.contextTokens !== undefined && m.contextWindow !== undefined && m.contextWindow > 0 && m.contextTokens <= m.contextWindow) {
      const progress = element("progress", "at-context-progress"); progress.max = m.contextWindow; progress.value = m.contextTokens; progress.setAttribute("aria-label", "上下文占用"); contextStats!.body.insertBefore(progress, contextStats!.body.children[1]!);
    }
    positionStatistics();
  }
  function clearRange(): void {
    const state = current(); if (!state) return;
    state.range = undefined; renderContent();
  }
  function onRangeKey(event: KeyboardEvent): void { if (event.key === "Escape") closePopovers(); if (event.key === "Escape" && (current()?.range || overviewDrag)) { cancelRange(); clearRange(); } }
  function position(event: PointerEvent): number {
    const rect = overview.querySelector(".at-overview-track")?.getBoundingClientRect();
    return rect?.width ? Math.max(0, Math.min(100, (event.clientX - rect.left) / rect.width * 100)) : 0;
  }
  function startRange(event: PointerEvent): void {
    if (event.button !== 0 || !current()?.loaded || !(event.target instanceof Element) || !event.target.closest(".at-overview-track")) return;
    const state = current()!;
    overviewDrag = { pointerId: event.pointerId, start: position(event), end: position(event), x: event.clientX, moved: false, epoch, clickedId: event.target.closest<HTMLElement>("[data-event-id]")?.dataset.eventId, items: overviewItems(state.events, state.layout), previous: state.range };
    overview.focus({ preventScroll: true });
    overview.setPointerCapture(event.pointerId);
  }
  function moveRange(event: PointerEvent): void {
    const drag = overviewDrag, state = current(); if (!drag || !state || drag.pointerId !== event.pointerId) return;
    if (Math.abs(event.clientX - drag.x) < 4 && !drag.moved) return;
    drag.moved = true; drag.end = position(event); state.follow = false;
    state.range = { ids: rangeEventIds(drag.items, drag.start, drag.end), from: Math.min(drag.start, drag.end), to: Math.max(drag.start, drag.end), layout: state.layout };
    paintRange(); event.preventDefault();
  }
  function finishRange(event: PointerEvent): void {
    const drag = overviewDrag; if (!drag || drag.pointerId !== event.pointerId) return;
    overviewDrag = undefined;
    if (overview.hasPointerCapture(event.pointerId)) overview.releasePointerCapture(event.pointerId);
    // 指针捕获会把click重定向到父容器；无拖动时显式保持原有单点选择。
    if (!drag.moved) {
      const event = current()?.events.find(item => item.id === drag.clickedId);
      if (event && drag.epoch === epoch) selectEvent(event, true);
      return;
    }
    suppressOverviewClick = true; setTimeout(() => { suppressOverviewClick = false; }, 0);
    const state = current(); if (!state || drag.epoch !== epoch) return;
    state.selectedId = undefined;
    state.view = "ledger"; state.query = search.value = ""; state.filter = "all"; filter.value = "all";
    if (!state.range?.ids.length) state.range = undefined;
    if (state.range) for (const event of state.events) if (state.range.ids.includes(event.id)) state.collapsed.delete(turnScope(event));
    renderContent();
    if (state.range) content.querySelector<HTMLElement>(".is-in-range")?.scrollIntoView({ block: "nearest" });
  }
  function cancelRange(): void {
    const drag = overviewDrag; if (!drag) return;
    overviewDrag = undefined;
    if (overview.hasPointerCapture(drag.pointerId)) overview.releasePointerCapture(drag.pointerId);
    if (current() && drag.epoch === epoch) current()!.range = drag.previous;
    paintRange();
  }
  function paintRange(): void {
    const state = current(), ids = new Set(state?.range?.ids ?? []);
    for (const node of [...overview.querySelectorAll<HTMLElement>("[data-event-id]"), ...content.querySelectorAll<HTMLElement>("[data-event-id]")]) {
      node.classList.toggle("is-in-range", ids.has(node.dataset.eventId!));
      node.classList.toggle("is-outside-range", ids.size > 0 && !ids.has(node.dataset.eventId!));
    }
    overview.querySelector(".at-range-layer")?.remove();
    const plot = overview.querySelector<HTMLElement>(".at-overview-plot"), track = overview.querySelector<HTMLElement>(".at-overview-track"), range = state?.range;
    if (plot && track && range && range.layout === state?.layout) {
      const layer = element("div", "at-range-layer"), band = element("div", "at-range-band");
      layer.style.left = (track.getBoundingClientRect().left - plot.getBoundingClientRect().left) + "px";
      // 选区相对轨道使用百分比，侧栏调整宽度时仍与色块对齐，无需持续resize监听。
      band.style.left = range.from + "%";
      band.style.width = (range.to - range.from) + "%";
      layer.append(band); plot.append(layer);
    }
  }
  function renderRangeInspector(state: ReadingState): void {
    const events = state.events.filter(event => state.range!.ids.includes(event.id));
    const header = element("header", "at-inspector-header");
    header.append(element("strong", "", "框选 " + events.length + " 条记录"), action("清除", clearRange, "at-button")); inspector.append(header);
    const body = element("div", "at-inspector-body");
    const counts = events.reduce<Record<string, number>>((all, event) => { const name = KIND_LABELS[event.kind]; all[name] = (all[name] || 0) + 1; return all; }, {});
    body.append(element("p", "at-note", Object.entries(counts).map(([name, n]) => name + " " + n).join(" · ")));
    const sum = selectedRequestTokens(events);
    body.append(usageFacts("框选中的明确请求用量（" + sum.requests + "次请求）", sum.usage), element("p", "at-note", "只累加明确请求记录，累计快照与整轮用量不重复计数；没有对应请求记录的消息不会猜测Token归属。"));
    for (const event of events.slice(0, 100)) body.append(action(KIND_LABELS[event.kind] + " · " + (event.toolName || event.preview || event.title).slice(0, 80), () => selectEvent(event), "at-range-item"));
    if (events.length > 100) body.append(element("p", "at-note", "此处列出前100条，全部选中记录仍在左侧高亮。"));
    inspector.append(body);
  }

  function renderOverview(): void {
    const state = current(); overview.replaceChildren();
    if (overview.hidden) return;
    if (!state?.loaded || !state.events.length) { overview.append(element("p", "at-overview-empty", "记录载入后显示输入、模型与工具的轨迹概览")); return; }
    const items = overviewItems(state.events, state.layout);
    const plot = element("div", "at-overview-plot");
    const scroller = element("div", "at-overview-scroller");
    plot.style.width = (state.overviewZoom * 100) + "%";
    scroller.append(plot); overview.append(scroller);
    scroller.addEventListener("scroll", () => { state.overviewScroll = scroller.scrollLeft; }, { passive: true });
    const zoom = (factor: number, anchor = scroller.clientWidth / 2) => {
      const oldWidth = plot.getBoundingClientRect().width;
      const ratio = oldWidth ? (scroller.scrollLeft + anchor) / oldWidth : 0;
      state.overviewZoom = Math.max(1, Math.min(16, factor));
      plot.style.width = (state.overviewZoom * 100) + "%";
      scroller.scrollLeft = ratio * plot.getBoundingClientRect().width - anchor;
      state.overviewScroll = scroller.scrollLeft;
      paintRange();
    };
    scroller.addEventListener("wheel", event => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      zoom(state.overviewZoom * (event.deltaY < 0 ? 1.4 : 1 / 1.4), event.clientX - scroller.getBoundingClientRect().left);
    }, { passive: false });
    for (const [kind, label] of [["input", "输入"], ["model", "模型"], ["tool", "工具"]] as const) {
      const lane = element("div", "at-overview-lane"); lane.append(element("span", "at-overview-label", label));
      const track = element("div", "at-overview-track");
      for (const item of items.filter(item => item.lane === kind)) {
        const bar = action("", () => { if (!suppressOverviewClick) selectEvent(item.event, true); }, `at-overview-mark at-overview-${kind}${item.point ? " is-point" : ""}${state.selectedId === item.event.id ? " is-selected" : ""}${item.event.status === "failed" ? " is-failed" : ""}`);
        bar.style.left = `${item.left}%`; if (!item.point) bar.style.width = `${Math.max(0, item.width)}%`;
        bar.title = `${item.event.turnNumber === undefined ? "未标识回合" : "第 " + item.event.turnNumber + " 回合"}${item.event.stepNumber === undefined ? "" : " · 工具第 " + item.event.stepNumber + " 步"} · ${KIND_LABELS[item.event.kind]}：${item.event.toolName || item.event.title}\n${item.event.preview.slice(0, 120)}\n${clock(item.event.timestamp)} · ${formatDuration(eventSpan(item.event)?.durationMs)}`;
        bar.setAttribute("aria-label", bar.title); bar.dataset.eventId = item.event.id; track.append(bar);
      }
      lane.append(track); plot.append(lane);
    }
    const label = state.layout === "time" ? "点为单次记录，横条为已记录区间；空隙不代表思考时间" : state.layout === "turn" ? "按窗口内回合分段均分，不表示真实时长" : "按已记录事件顺序均分，不表示真实时长";
    const caption = element("div", "at-overview-caption", turnWindowLabel(state.events) + " · " + state.events.length + "/" + state.total + " 条；" + label + "；拖动框选");
    caption.title = caption.textContent ?? "";
    const zoomControls = element("span", "at-overview-zoom");
    zoomControls.append(action("−", () => zoom(state.overviewZoom / 2), "at-zoom-button"), action("适配窗口", () => { zoom(1); }, "at-zoom-button"), action("＋", () => zoom(state.overviewZoom * 2), "at-zoom-button"));
    zoomControls.firstElementChild!.setAttribute("aria-label", "缩小概览"); zoomControls.lastElementChild!.setAttribute("aria-label", "放大概览");
    zoomControls.title = "Ctrl+滚轮缩放，横向滚动查看；只涉及已加载记录";
    caption.append(zoomControls); overview.append(caption);
    scroller.scrollLeft = state.overviewScroll;
    if (state.range) {
      const selected = state.events.filter(event => state.range!.ids.includes(event.id));
      const summary = element("div", "at-range-summary");
      summary.append(element("span", "", "已选 " + selected.length + " 条（当前已加载窗口）"), action("清除框选", clearRange, "at-toolbar-button"));
      overview.append(summary);
    }
    paintRange();
  }

  function renderContent(prepend = false): void {
    const state = current();
    const oldTop = viewport.scrollTop, oldHeight = viewport.scrollHeight;
    const focusedGroup = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.traceGroup : undefined;
    const focusedTurn = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.turnStart : undefined;
    const focusedEvidence = document.activeElement instanceof HTMLElement ? document.activeElement.closest<HTMLElement>("[data-evidence-id]")?.dataset.evidenceId : undefined;
    const focusedId = document.activeElement instanceof HTMLElement ? document.activeElement.closest<HTMLElement>("[data-event-id]")?.dataset.eventId : undefined;
    updateChrome(); renderOverview(); currentHost.replaceChildren(renderCurrent(state?.execution, selectEvidence, state?.activityExpanded)); content.replaceChildren();
    if (!state) { content.append(empty("尚未绑定当前聊天", "请从 Codex 当前聊天的执行轨迹入口打开面板。")); renderInspector(); return; }
    if (!state.loaded) { content.append(empty("正在读取执行记录", "仅读取这条聊天在本机保存的记录。")); renderInspector(); return; }
    if (state.diagnostics.length) {
      const diagnostic = element("details", "at-diagnostics"); diagnostic.append(element("summary", "", `${state.diagnostics.length} 项数据提示`));
      const list = element("ul"); for (const item of state.diagnostics) list.append(element("li", "", item)); diagnostic.append(list); content.append(diagnostic);
    }
    const earlier = element("div", "at-window-control");
    if (state.hasMore) {
      const button = action("加载更早记录", () => { state.follow = false; updateChrome(); void loadTimeline("older", true); }, "at-button at-earlier");
      button.disabled = timelinePending.has(epoch); earlier.append(button);
    } else earlier.append(element("span", "", state.diagnostics.some(note => /3000|retention|Older events/.test(note)) ? "已到保留窗口的开始" : "已到已记录的开始"));
    if (state.total > state.events.length) earlier.append(element("span", "", `显示 ${state.events.length} 条，界面窗口上限 ${MAX_VISIBLE_EVENTS} 条`));
    if (state.view === "ledger" || state.view === "parallel") content.append(earlier);
    const events = filterEvents(state.events, state.query, state.filter);
    if (state.view === "tasks") content.append(renderTasks(state.execution, selectEvidence, state.activityExpanded));
    else if (state.view === "files") content.append(renderFiles(state.execution, selectEvidence, state.activityExpanded));
    else if (state.view === "issues") content.append(renderIssues(state.execution, selectEvidence));
    else if (!events.length) content.append(empty(state.events.length ? "没有匹配的记录" : "尚无可显示记录", state.events.length ? "搜索仅覆盖已加载窗口，可调整筛选或加载更早记录。" : "在跟随状态下，新写入的记录会自动出现。"));
    else if (state.view === "parallel") content.append(renderParallel(events));
    else {
      content.append(renderTrace(events, {
        collapsed: state.collapsed, groups: state.traceGroups, selectedId: state.selectedId,
        interacted: () => { state.follow = false; state.scrollTop = viewport.scrollTop; updateChrome(); },
        rangeIds: state.range?.ids, filtering: Boolean(state.query) || state.filter !== "all", renderEvent,
        changed: () => { state.follow = false; state.scrollTop = viewport.scrollTop; renderContent(); },
      }));
    }
    renderInspector();
    paintRange();
    if (state.follow) moveScroll(state.view === "files" || state.view === "issues" ? 0 : viewport.scrollHeight);
    else moveScroll(prepend ? oldTop + viewport.scrollHeight - oldHeight : state.scrollTop);
    if (focusedGroup) [...content.querySelectorAll<HTMLElement>("[data-trace-group]")].find(node => node.dataset.traceGroup === focusedGroup)?.focus({ preventScroll: true });
    if (focusedTurn) [...content.querySelectorAll<HTMLElement>("[data-turn-start]")].find(node => node.dataset.turnStart === focusedTurn)?.focus({ preventScroll: true });
    if (focusedId) [...content.querySelectorAll<HTMLButtonElement>(".at-event-trigger")].find(node => node.dataset.eventId === focusedId)?.focus({ preventScroll: true });
    if (focusedEvidence) [...root.querySelectorAll<HTMLElement>("[data-evidence-id]")].find(node => node.dataset.evidenceId === focusedEvidence)?.focus({ preventScroll: true });
    ensureDetails();
  }

  function selectEvidence(eventId: string): void {
    const state = current(), evidence = state?.execution?.evidence[eventId];
    if (!state || !evidence) return;
    state.activityExpanded.delete("current-details");
    const existing = state.events.find(event => event.id === eventId);
    if (!existing) state.evidenceEvent = { ...evidence, actor: "", rawRefs: [] };
    selectEvent(existing ?? state.evidenceEvent!);
  }
  function selectedEvent(state: ReadingState, id: string): TraceEventDTO | undefined {
    return state.events.find(event => event.id === id) ?? (state.evidenceEvent?.id === id ? state.evidenceEvent : undefined);
  }
  function empty(heading: string, description: string): HTMLElement {
    const node = element("div", "at-empty"); node.append(element("h2", "", heading), element("p", "", description)); return node;
  }

  function renderEvent(event: TraceEventDTO): HTMLElement {
    const selected = current()?.selectedId === event.id;
    const row = action("", () => selectEvent(event), `at-event-trigger at-kind-${event.kind}${selected ? " is-selected" : ""}`);
    row.dataset.eventId = event.id; row.setAttribute("aria-pressed", String(selected));
    row.append(element("span", "at-kind", event.kind === "user" && event.inputNumber && event.inputNumber > 1 ? `补充 ${event.inputNumber - 1}` : KIND_LABELS[event.kind]));
    if (event.kind === "assistant" && ["commentary", "final", "final_answer"].includes(event.channel ?? "")) row.append(element("span", "at-channel", event.channel === "commentary" ? "进展" : "答复"));
    if (event.stepNumber !== undefined) row.append(element("span", "at-step", String(event.stepNumber)));
    if (event.kind === "tool") row.append(element("code", "at-tool-name", event.toolName || "工具名未记录"));
    const summary = element("span", "at-preview");
    const text = event.boundary ? event.title : event.operation?.command || event.preview || event.title;
    if (event.kind === "tool") {
      summary.classList.add("at-tool-flow");
      summary.append(element("span", "at-tool-input", text));
      if (event.resultPreview !== undefined) summary.append(element("span", "at-tool-arrow", "→"), element("span", "at-tool-output", event.resultPreview || "空结果"));
    } else summary.textContent = text;
    summary.title = text + (event.resultPreview === undefined ? "" : "\n→ " + event.resultPreview); row.append(summary);
    if (event.actor !== "user" && event.actor !== activeId && event.actor !== "主 Agent") row.append(element("span", "at-actor", event.actor));
    if (event.truncated) row.append(element("span", "at-truncated", "截断"));
    const state = element("span", `at-event-status at-status-${event.status}`, event.kind === "tool" && event.status === "unknown" && event.toolCallRecorded && !event.toolResultRecorded ? "返回未记录" : STATUS_LABELS[event.status]);
    row.append(state); const stamp = element("time", "at-event-time", clock(event.timestamp)); stamp.title = event.timestamp; row.append(stamp);
    row.title = `${event.kind === "user" && event.inputNumber && event.inputNumber > 1 ? "补充消息 " + (event.inputNumber - 1) + " · " : ""}${KIND_LABELS[event.kind]} · ${event.title}\n${event.preview}`;
    return row;
  }

  function selectEvent(event: TraceEventDTO, reveal = false): void {
    const state = current(); if (!state) return;
    if (reveal || state.range && !state.range.ids.includes(event.id)) state.range = undefined;
    if (reveal) { state.view = "ledger"; state.query = search.value = ""; state.filter = "all"; filter.value = "all"; }
    state.follow = false; state.selectedId = event.id; state.tab = "overview";
    state.collapsed.delete(turnScope(event)); renderContent();
    if (reveal) [...content.querySelectorAll<HTMLElement>(".at-event-trigger")].find(node => node.dataset.eventId === event.id)?.scrollIntoView({ block: "nearest" });
  }
  function closeInspector(): void {
    const state = current(); if (!state) return; state.selectedId = undefined; renderContent();
  }

  // 检查器只读选中事件的 DTO；原始页是有界投影，缺结果/Schema 时不以摘要冒充。
  let inspectorView = "";
  function renderInspector(): void {
    const state = current();
    const identity = JSON.stringify([activeId, state?.generation, state?.selectedId, state?.tab, state?.range?.ids]);
    const scroll = inspector.querySelector<HTMLElement>(".at-inspector-body")?.scrollTop ?? 0;
    renderInspectorBody();
    const body = inspector.querySelector<HTMLElement>(".at-inspector-body");
    if (body && identity === inspectorView) body.scrollTop = scroll;
    inspectorView = identity;
  }
  function renderInspectorBody(): void {
    const state = current(); const event = state?.selectedId ? selectedEvent(state, state.selectedId) : undefined;
    const hasRange = Boolean(state?.range?.ids.length);
    inspector.hidden = !event && !hasRange; workspace.classList.toggle("has-inspector", Boolean(event) || hasRange);
    inspector.replaceChildren();
    if (state && !event && hasRange) { renderRangeInspector(state); return; }
    if (!state || !event) return;
    const heading = element("header", "at-inspector-header");
    heading.append(element("span", `at-kind at-kind-${event.kind}`, event.kind === "user" && event.inputNumber && event.inputNumber > 1 ? `补充 ${event.inputNumber - 1}` : KIND_LABELS[event.kind]), element("strong", "at-inspector-title", event.toolName || event.title));
    const close = action("", closeInspector, "at-icon-button"); close.append(icon("close")); close.title = "关闭详情"; close.setAttribute("aria-label", "关闭详情"); heading.append(close); inspector.append(heading);
    const tabs = element("div", "at-inspector-tabs"); tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", "记录详情分类");
    const options = event.kind === "tool" ? [["overview", "概述"], ["input", "参数"], ["output", "结果"], ["schema", "Schema"], ["raw", "原始"], ["timing", "计时"]] : [["overview", "概述"], ["output", "内容"], ["raw", "原始"], ["source", "来源"], ["timing", "计时"]];
    if (!options.some(([id]) => id === state.tab)) state.tab = "overview";
    for (const [id, label] of options) {
      const button = action(label!, () => { state.tab = id!; renderInspector(); }, "at-inspector-tab");
      button.setAttribute("role", "tab"); button.setAttribute("aria-selected", String(state.tab === id)); tabs.append(button);
    }
    inspector.append(tabs);
    const body = element("div", "at-inspector-body"); body.setAttribute("role", "tabpanel"); body.setAttribute("aria-label", options.find(([id]) => id === state.tab)![1]!); inspector.append(body);
    const detail = details.get(key(activeId, event.id)); const error = detailErrors.get(key(activeId, event.id));
    const facts = (pairs: Array<[string, unknown]>) => {
      const dl = element("dl", "at-facts");
      for (const [label, value] of pairs) { if (value === undefined || value === "") continue; dl.append(element("dt", "", label), element("dd", "", String(value))); }
      body.append(dl);
    };
    const sourceFacts = () => {
      facts([["聊天 ID", event.sessionId], ["Codex回合", event.turnNumber === undefined ? "未标识" : `第 ${event.turnNumber} 回合`], ["工具步骤", event.stepNumber === undefined ? undefined : `第 ${event.stepNumber} 步`], ["回合 ID", event.turnId || "未记录"], ["调用 ID", event.callId], ["响应 ID", event.responseId], ["Agent", event.actor], ["记录类型", event.sourceTypes?.join(" / ") || event.rawRefs.map(ref => ref.recordType).filter((value, i, all) => all.indexOf(value) === i).join(" / ")], ["原始位置", event.rawRefs.map(ref => `第 ${ref.line} 行`).join("、") || "未提供"]]);
    };
    if (state.tab === "timing") {
      facts([["开始时间", event.timestamp || "未记录"], ["结束时间", event.endTime || "未记录"], [event.boundary ? "回合耗时" : "已记录时长", formatDuration(event.boundary ? event.timing?.durationMs : eventSpan(event)?.durationMs)], ["首Token延迟（回合）", formatDuration(event.timing?.timeToFirstTokenMs)], ["回合平均输出速率", rate(event.timing?.averageOutputTokensPerSecond)], ["纯生成吞吐", "未记录"]]);
      body.append(element("p", "at-note", "只展示记录中可验证的时间。未知时长保持未知，不把事件间的空隙当作模型思考时间。")); return;
    }
    if (state.tab === "source") { sourceFacts(); return; }
    if (state.tab === "overview") {
      facts([["Codex回合", event.turnNumber === undefined ? "未标识" : `第 ${event.turnNumber} 回合`], ["工具步骤", event.stepNumber === undefined ? undefined : `第 ${event.stepNumber} 步`], ["状态", STATUS_LABELS[event.status]], ["通道", event.channel], ["配对", event.kind !== "tool" ? undefined : event.toolCallRecorded && event.toolResultRecorded ? "已记录调用与返回" : event.toolResultRecorded ? "仅记录返回" : event.toolCallRecorded ? "仅记录调用，返回未记录" : "记录未提供配对标识"], ["模型", event.model], [event.boundary ? "回合耗时" : "时长", formatDuration(event.boundary ? event.timing?.durationMs : eventSpan(event)?.durationMs)]]);
      if (event.childSessionIds?.length) {
        body.append(element("h3", "at-section-heading", "关联子会话"));
        for (const id of event.childSessionIds) {
          const known = sessions.find(session => session.id === id);
          body.append(action(`查看子 Agent · ${known?.agentName || id.slice(0, 8)}`, () => { explicitChildren.add(id); activate(id); }, "at-button at-child-link"));
        }
      }
      if (event.tokens) body.append(usageFacts(event.tokenScope === "turn" ? "本轮已记录用量" : "本请求已记录用量", event.tokens));
      if (event.timing) facts([["回合平均输出速率", rate(event.timing.averageOutputTokensPerSecond)], ["首Token延迟（回合）", formatDuration(event.timing.timeToFirstTokenMs)]]);
      if (event.usage) body.append(payload("原始用量字段", event.usage));
      if (detail?.metadata) {
        const metadata = element("details", "at-record-metadata"); metadata.append(element("summary", "", "记录元数据"), payload("元数据", detail.metadata)); body.append(metadata);
      }
    }
    if (event.truncated) body.append(element("p", "at-warning", "该记录有截断或省略字段，当前内容并不完整。"));
    if (!detail) {
      body.append(element("p", "at-note", error ? `详情读取失败：${error}` : "正在按需读取详情…"));
      if (error) body.append(action("重试读取", () => { detailErrors.delete(key(activeId, event.id)); ensureDetails(); })); return;
    }
    if (state.tab === "schema") {
      const schema = detail.metadata?.schema ?? detail.metadata?.inputSchema;
      body.append(schema === undefined ? element("p", "at-note", detail.metadata?.schemaOmitted ? "Schema 因本地保留预算已省略。" : "这条 Codex 日志没有保存工具 Schema，无法从参数反推出原始定义。可在“原始”中查看实际保存的字段。") : payload("已记录 Schema", schema));
    } else if (state.tab === "raw") {
      body.append(element("p", "at-note", "以下是保留的 JSON 可读投影：加密内容、媒体负载及超出预算的内容可能已省略。"), payload("原始记录", detail.raw)); sourceFacts();
    } else {
      if (state.tab !== "output" && detail.input !== undefined) body.append(payload("参数", detail.input));
      if (state.tab !== "input") {
        if (event.kind === "tool" && detail.output === undefined) body.append(element("p", "at-note", "尚未记录工具结果。"));
        else body.append(payload(event.kind === "tool" ? "结果" : event.kind === "reasoning" ? "公开推理摘要" : "消息内容", detail.output ?? event.preview));
      }
      if (state.tab === "input" && detail.input === undefined) body.append(element("p", "at-note", "未记录输入参数。"));
      if (state.tab === "overview") {
        const origin = element("details", "at-origin"); origin.append(element("summary", "", "来源与身份"));
        const box = element("div"); origin.append(box); body.append(origin);
        const previous = body.lastChild; sourceFacts(); const dl = body.lastChild; if (dl && dl !== previous) box.append(dl);
      }
    }
  }

  async function copy(text: string, button: HTMLButtonElement): Promise<void> {
    try { await navigator.clipboard.writeText(text); button.dataset.copied = "true"; button.title = "已复制"; setTimeout(() => { if (!disposed) { delete button.dataset.copied; button.title = "复制"; } }, 1600); }
    catch { button.title = "复制失败，请选择文本后复制"; }
  }
  function payload(label: string, value: unknown): HTMLElement {
    const section = element("section", "at-payload"); const heading = element("div", "at-payload-heading"); heading.append(element("h3", "", label));
    const text = stringify(value); const button = action("", () => { void copy(text, button); }, "at-icon-button at-copy"); button.append(icon("copy")); button.title = `复制${label}`; button.setAttribute("aria-label", button.title); heading.append(button); section.append(heading);
    if (value !== null && typeof value === "object") section.append(jsonTree(value));
    else {
      const pre = element("pre", "at-code"); const shown = text.slice(0, TEXT_LIMIT);
      if (/^(@@|\*\*\* (Begin Patch|Update File|Add File|Delete File)|diff --git|--- |\+\+\+ )/m.test(shown)) {
        pre.classList.add("at-diff");
        for (const line of shown.split("\n")) pre.append(element("span", line.startsWith("+") && !line.startsWith("+++") ? "at-diff-add" : line.startsWith("-") && !line.startsWith("---") ? "at-diff-remove" : /^(?:@@|\*\*\*|diff --git|--- |\+\+\+ )/.test(line) ? "at-diff-header" : "", line));
      } else pre.textContent = shown;
      section.append(pre);
      if (text.length > TEXT_LIMIT) section.append(element("p", "at-note", `显示前 ${TEXT_LIMIT.toLocaleString()} 字符；复制按钮复制服务保留的完整内容。`));
    }
    return section;
  }
  function jsonTree(value: unknown, name = "", depth = 0): HTMLElement {
    if (value !== null && typeof value === "object" && depth < 8) {
      const array = Array.isArray(value), entries = Object.entries(value);
      const node = element("details", "at-json-node"); node.open = depth < 2;
      node.append(element("summary", "", `${name ? name + ": " : ""}${array ? "[" : "{"} ${entries.length} ${array ? "项" : "个字段"} ${array ? "]" : "}"}`));
      let populated = false;
      const fill = () => {
        if (populated || !node.open) return; populated = true;
        const children = element("div", "at-json-children");
        for (const [key, item] of entries.slice(0, 200)) children.append(jsonTree(item, array ? `[${key}]` : key, depth + 1));
        if (entries.length > 200) children.append(element("p", "at-note", "此层仅呈现前200项；可复制保留的完整JSON。")); node.append(children);
      };
      node.addEventListener("toggle", fill); fill(); return node;
    }
    const node = element("div", "at-json-leaf");
    if (name) node.append(element("span", "at-json-key", name + ": "));
    const text = stringify(value); node.append(element("span", typeof value === "string" ? "at-json-string" : "at-json-value", text.slice(0, TEXT_LIMIT)));
    if (text.length > TEXT_LIMIT) node.append(element("span", "at-note", " …内容已限制显示，复制可获取保留的完整值")); return node;
  }

  function ensureDetails(): void {
    const state = current(), eventId = state?.selectedId;
    if (!state || !eventId || disposed || document.hidden) return;
    const cacheKey = key(activeId, eventId);
    if ((details.has(cacheKey) && detailVersions.get(cacheKey) === state.detailVersion) || detailPending.has(cacheKey) || detailErrors.has(cacheKey) || detailPending.size >= DETAIL_LIMIT) return;
    // 聊天、详情版本与选中 ID 都匹配才写回，旧结果不能盖回另一聊天或新版本的详情。
    const id = activeId, token = epoch, version = state.detailVersion, generation = state.generation, requestId = ++detailSerial;
    detailPending.set(cacheKey, requestId);
    void client.readDetail(id, eventId).then(detail => {
      if (disposed || token !== epoch || generation !== state.generation || state.selectedId !== eventId) return;
      // 明确子任务的事件可显示在父轨迹中；事件ID必须与选中项完全一致。
      const expected = selectedEvent(state, eventId);
      if (detail.event.id !== eventId || detail.event.sessionId !== expected?.sessionId) throw new Error("详情与所选事件不匹配。");
      details.delete(cacheKey); details.set(cacheKey, detail); detailVersions.set(cacheKey, version);
      // 迟到但同源的详情可以先显示；不覆盖比它更新的列表状态，随后补读最新详情。
      if (version === state.detailVersion) { state.events = state.events.map(event => event.id === eventId ? detail.event : event); if (state.evidenceEvent?.id === eventId) state.evidenceEvent = detail.event; }
      while (details.size > DETAIL_LIMIT) { const oldest = details.keys().next().value!; details.delete(oldest); detailVersions.delete(oldest); }
    }).catch(error => {
      if (!disposed && token === epoch && version === state.detailVersion && state.selectedId === eventId) {
        detailErrors.set(cacheKey, message(error)); while (detailErrors.size > DETAIL_LIMIT) detailErrors.delete(detailErrors.keys().next().value!);
      }
    }).finally(() => {
      if (detailPending.get(cacheKey) === requestId) detailPending.delete(cacheKey);
      if (!disposed && token === epoch && !document.hidden) renderContent();
      if (!disposed && !document.hidden) ensureDetails();
    });
  }

  function renderParallel(events: TraceEventDTO[]): HTMLElement {
    const area = element("section", "at-parallel");
    area.setAttribute("aria-label", "按参与者排列的并行时间线");
    const lanes = actorLanes(events);
    if (!lanes.length) { area.append(empty("没有可定位的时间记录", "时间字段缺失的记录仍可在事件视图中查看。")); return area; }
    const spans = lanes.flatMap(lane => lane.items);
    const min = Math.min(...spans.map(span => span.start));
    const max = Math.max(...spans.map(span => span.end ?? span.start));
    const range = Math.max(max - min, 1);
    const scale = element("div", "at-time-scale");
    scale.append(element("span", "at-lane-heading", "参与者"));
    const ticks = element("div", "at-ticks");
    for (let i = 0; i <= 4; i++) {
      const tick = element("span", "", clock(min + (max - min) * i / 4));
      tick.style.left = `${i * 25}%`;
      ticks.append(tick);
    }
    scale.append(ticks);
    area.append(scale);
    for (const lane of lanes) {
      const row = element("div", "at-lane");
      const label = element("div", "at-lane-label", lane.actor);
      label.title = lane.actor;
      const track = element("div", "at-lane-track");
      track.style.height = `${Math.max(1, lane.tracks) * 30 + 14}px`;
      for (const span of lane.items) {
        const bar = action("", () => selectEvent(span.event), `at-span at-span-${span.event.kind} at-status-${span.event.status}${span.end === undefined ? " at-span-point" : ""}${current()!.selectedId === span.event.id ? " is-selected" : ""}`);
        bar.dataset.eventId = span.event.id;
        bar.style.left = `${(span.start - min) / range * 100}%`;
        bar.style.top = `${span.track * 30 + 8}px`;
        if (span.end !== undefined) bar.style.width = `${Math.max(0, (span.end - span.start) / range * 100)}%`;
        const description = `${span.event.title}，${STATUS_LABELS[span.event.status]}，${clock(span.start)}，${formatDuration(span.durationMs)}`;
        bar.title = description;
        bar.setAttribute("aria-label", description);
        if (span.end !== undefined) bar.append(element("span", "", span.event.toolName || KIND_LABELS[span.event.kind]));
        track.append(bar);
      }
      row.append(label, track);
      area.append(row);
    }
    const unknown = events.length - spans.length;
    const legend = element("p", "at-timeline-legend", `横条表示已记录区间，圆点表示单点记录或时长未知。${unknown ? `另有 ${unknown} 条记录缺少有效时间。` : ""}点击步骤查看详情。`);
    area.append(legend);
    if (!current()!.selectedId) area.append(element("p", "at-parallel-empty", "选择步骤，在右侧查看参数、结果和原始记录。"));
    return area;
  }

  function onVisibility(): void {
    if (!document.hidden && !updateChecked) void checkUpdates();
    if (!document.hidden && updateBusy && activeUpdateId) void pollUpdate(activeUpdateId);
    if (document.hidden) closePopovers();
    if (!document.hidden && current()?.loaded) renderContent();
    else updateChrome();
    if (!document.hidden) {
      if (current() && !current()!.paused) void loadTimeline("latest");
      ensureDetails();
    }
  }
  document.addEventListener("visibilitychange", onVisibility);
  // 向上阅读只停自动滚动，仍可原位更新；显式暂停或隐藏页面才停止周期读数。
  const timer = setInterval(() => { if (!disposed && !document.hidden && current() && !current()!.paused) void loadTimeline("latest"); }, 1000);

  void (async () => {
    try {
      const initial = await client.bootstrap();
      if (disposed) return;
      bootstrap = initial;
      if (!document.hidden) void checkUpdates();
      versionLabel.textContent = `面板 v${VERSION} · 服务 ${initial.version ? "v" + initial.version : "未提供版本"}`;
      if (initial.canSelectSession) {
        sessions = await client.listSessions();
        if (disposed) return;
        if (initial.session && !sessions.some(session => session.id === initial.session!.id)) sessions.unshift(initial.session);
        sessionSelect.hidden = false;
        for (const session of sessions) {
          const option = element("option", "", session.title || session.id);
          option.value = session.id;
          sessionSelect.append(option);
        }
      } else if (initial.session) sessions = [initial.session];
      const selected = initial.session ?? (initial.canSelectSession ? sessions[0] : undefined);
      if (selected) { rootId = selected.id; activate(selected.id); }
      else {
        updateChrome();
        content.replaceChildren(empty(initial.canSelectSession ? "没有可读取的本地会话" : "尚未获得当前聊天身份", initial.canSelectSession ? "在 Codex 创建一条聊天，再重新打开面板。" : "请从对应聊天的插件入口重新打开；面板不会猜测或展示其他会话。"));
      }
    } catch (error) {
      if (!disposed) { updateChrome(); showError(`面板初始化失败：${message(error)}`); }
    }
  })();

  return () => {
    disposed = true;
    statsResize.disconnect();
    document.removeEventListener("pointerdown", closeOutside, true);
    document.removeEventListener("focusin", closeOutside);
    window.removeEventListener("blur", closePopovers);
    overviewDrag = undefined;
    root.removeEventListener("keydown", onRangeKey);
    epoch++;
    clearInterval(timer);
    if (queryTimer) clearTimeout(queryTimer);
    document.removeEventListener("visibilitychange", onVisibility);
    viewport.removeEventListener("scroll", onScroll);
    clearTimeout(updateTimer);
    details.clear(); detailVersions.clear();
    states.clear();
    client.dispose();
    root.replaceChildren();
    root.classList.remove("at-root");
  };
}
