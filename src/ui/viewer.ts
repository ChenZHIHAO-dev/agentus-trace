import type { BootstrapDTO, SessionSummary, TraceClient, TraceDetailDTO, TraceEventDTO, TraceKind } from "../core/contracts.js";
import { actorLanes, eventSpan, filterEvents, formatDuration, reconcileTimelineWindow, MAX_VISIBLE_EVENTS } from "./view-model.js";
import type { KindFilter } from "./view-model.js";

interface ReadingState {
  session: SessionSummary;
  events: TraceEventDTO[];
  total: number;
  revision: number;
  generation?: number;
  detailVersion: number;
  hasMore: boolean;
  nextBefore?: number;
  diagnostics: string[];
  expanded: Set<string>;
  query: string;
  filter: KindFilter;
  view: "ledger" | "parallel";
  follow: boolean;
  scrollTop: number;
  loaded: boolean;
  observedAt?: number;
  selectedId?: string;
}

const KIND_LABELS: Record<TraceKind, string> = {
  user: "用户", assistant: "助手", reasoning: "推理摘要", tool: "工具", context: "上下文", system: "系统",
};
const STATUS_LABELS: Record<TraceEventDTO["status"], string> = {
  recorded: "已记录", running: "执行中", succeeded: "成功", failed: "失败", cancelled: "已取消", unknown: "状态未知",
};
const DETAIL_LIMIT = 4;
const TEXT_LIMIT = 50000;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function action(label: string, handler: () => void, className = "at-button"): HTMLButtonElement {
  const node = element("button", className, label);
  node.type = "button";
  node.addEventListener("click", handler);
  return node;
}
function clock(value: string | number, seconds = true): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未记录" : date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}), hour12: false });
}
function stringify(value: unknown): string {
  if (typeof value === "string") return value;
  try { return JSON.stringify(value, null, 2) ?? String(value); } catch { return "此记录无法序列化。"; }
}
function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }

/** 挂载只读视图。所有来源访问通过 TraceClient；面板本身不会调用模型或接管会话。 */
export function mountTraceViewer(root: HTMLElement, client: TraceClient): () => void {
  let bootstrap: BootstrapDTO | undefined;
  let disposed = false;
  let epoch = 0;
  let activeId = "";
  let sessions: SessionSummary[] = [];
  let programmaticScroll = false;
  const states = new Map<string, ReadingState>();
  const timelinePending = new Set<number>();
  const detailPending = new Map<string, number>();
  let detailSerial = 0;
  const details = new Map<string, TraceDetailDTO>();
  const detailErrors = new Map<string, string>();
  let queryTimer: ReturnType<typeof setTimeout> | undefined;

  root.classList.add("at-root");
  const shell = element("main", "at-shell");
  const header = element("header", "at-header");
  const identity = element("div", "at-identity");
  const brand = element("div", "at-brand", "Agentus Trace");
  const mode = element("span", "at-mode");
  brand.append(mode);
  const title = element("h1", "at-title", "执行轨迹");
  const project = element("div", "at-project", "正在绑定当前聊天…");
  identity.append(brand, title, project);
  const controls = element("div", "at-header-controls");
  const followButton = action("暂停跟随", toggleFollow, "at-button at-follow");
  const latestButton = action("回到最新", goLatest, "at-button at-latest");
  const sessionSelect = element("select", "at-session-select");
  sessionSelect.setAttribute("aria-label", "选择本地会话");
  sessionSelect.hidden = true;
  sessionSelect.addEventListener("change", () => activate(sessionSelect.value));
  controls.append(sessionSelect, followButton, latestButton);
  header.append(identity, controls);

  const toolbar = element("div", "at-toolbar");
  const searchWrap = element("label", "at-search");
  searchWrap.append(element("span", "at-search-symbol", "⌕"));
  const search = element("input");
  search.type = "search";
  search.placeholder = "搜索当前已加载的记录";
  search.setAttribute("aria-label", "搜索当前已加载的记录");
  search.addEventListener("input", () => {
    if (queryTimer) clearTimeout(queryTimer);
    queryTimer = setTimeout(() => {
      const state = current();
      if (!state) return;
      state.query = search.value;
      state.follow = false;
      state.scrollTop = 0;
      renderContent();
    }, 120);
  });
  searchWrap.append(search);
  const filter = element("select", "at-filter");
  filter.setAttribute("aria-label", "筛选记录类型");
  for (const [value, label] of [["all", "全部类型"], ...Object.entries(KIND_LABELS)]) {
    const option = element("option", "", label);
    option.value = value;
    filter.append(option);
  }
  filter.addEventListener("change", () => {
    const state = current();
    if (!state) return;
    state.filter = filter.value as KindFilter;
    state.follow = false;
    state.scrollTop = 0;
    renderContent();
  });
  const viewSwitch = element("div", "at-view-switch");
  viewSwitch.setAttribute("role", "group");
  viewSwitch.setAttribute("aria-label", "轨迹视图");
  const ledgerButton = action("事件", () => setView("ledger"), "at-view-button");
  const parallelButton = action("并行", () => setView("parallel"), "at-view-button");
  viewSwitch.append(ledgerButton, parallelButton);
  toolbar.append(searchWrap, filter, viewSwitch);

  const banner = element("div", "at-banner");
  banner.hidden = true;
  banner.setAttribute("role", "status");
  const status = element("div", "at-statusbar");
  const statusText = element("span", "at-status-text");
  const statusTime = element("span", "at-status-time");
  status.append(statusText, statusTime);
  const viewport = element("div", "at-viewport");
  viewport.setAttribute("aria-label", "会话执行记录");
  viewport.tabIndex = 0;
  const content = element("div", "at-content");
  viewport.append(content);
  viewport.addEventListener("scroll", onScroll, { passive: true });
  const footer = element("footer", "at-footer");
  footer.append(element("span", "", "只读记录"), element("span", "at-footer-hint", "公开推理摘要不代表完整内部思维"));
  shell.append(header, toolbar, banner, status, viewport, footer);
  root.replaceChildren(shell);

  function current(): ReadingState | undefined { return states.get(activeId); }
  function key(sessionId: string, eventId: string): string { return JSON.stringify([sessionId, eventId]); }
  function showError(text: string): void { banner.textContent = text; banner.hidden = false; }
  function clearError(): void { banner.hidden = true; banner.textContent = ""; }
  function invalidateSessionDetails(id: string): void {
    const belongsToSession = (cacheKey: string): boolean => (JSON.parse(cacheKey) as [string, string])[0] === id;
    for (const cacheKey of details.keys()) if (belongsToSession(cacheKey)) details.delete(cacheKey);
    for (const cacheKey of detailErrors.keys()) if (belongsToSession(cacheKey)) detailErrors.delete(cacheKey);
    // TraceClient 没有取消单个请求的接口；撤销身份令牌，使在途旧结果无法写回。
    for (const cacheKey of detailPending.keys()) if (belongsToSession(cacheKey)) detailPending.delete(cacheKey);
  }

  function updateChrome(): void {
    const state = current();
    mode.textContent = bootstrap?.mode === "demo" ? "合成演示" : bootstrap?.mode === "preview" ? "本地预览" : "当前聊天";
    title.textContent = state?.session.title || "执行轨迹";
    title.title = title.textContent;
    project.textContent = state ? state.session.cwd || "未记录项目目录" : "等待宿主提供当前聊天身份";
    project.title = state ? `${state.session.cwd}\n会话 ${state.session.id}${state.session.model ? `\n模型 ${state.session.model}` : ""}` : "";
    followButton.textContent = state?.follow ? "暂停跟随" : "继续跟随";
    followButton.setAttribute("aria-pressed", String(state?.follow ?? false));
    followButton.disabled = !state;
    latestButton.disabled = !state;
    search.disabled = !state;
    filter.disabled = !state;
    ledgerButton.setAttribute("aria-pressed", String(state?.view !== "parallel"));
    parallelButton.setAttribute("aria-pressed", String(state?.view === "parallel"));
    const visible = state ? filterEvents(state.events, state.query, state.filter).length : 0;
    const latest = state?.events.at(-1);
    statusText.replaceChildren();
    const followStatus = element("span", `at-live-label${state?.follow && !document.hidden ? " is-live" : ""}`, document.hidden ? "面板已隐藏" : state?.follow ? "正在跟随" : "已暂停刷新");
    statusText.append(followStatus, element("span", "", state ? `${visible} / ${state.total} 条记录` : "尚未载入记录"));
    if (latest) statusText.append(element("span", "at-last-status", `最近记录：${STATUS_LABELS[latest.status]}`));
    statusTime.textContent = state?.observedAt ? `读取于 ${clock(state.observedAt)}` : "";
    viewport.setAttribute("aria-busy", String(timelinePending.has(epoch)));
    const earlierButton = content.querySelector<HTMLButtonElement>(".at-earlier");
    if (earlierButton) earlierButton.disabled = timelinePending.has(epoch);
  }

  function setView(view: ReadingState["view"]): void {
    const state = current();
    if (!state) return;
    state.view = view;
    state.scrollTop = 0;
    renderContent();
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
    if (state.follow) { state.follow = false; updateChrome(); }
    else goLatest();
  }
  function goLatest(): void {
    const state = current();
    if (!state) return;
    state.follow = true;
    updateChrome();
    moveScroll(viewport.scrollHeight);
    void loadTimeline("latest", true);
  }

  function activate(id: string): void {
    if (!bootstrap || (!bootstrap.canSelectSession && id !== bootstrap.session?.id)) return;
    if (queryTimer) clearTimeout(queryTimer);
    if (current()) current()!.scrollTop = viewport.scrollTop;
    const session = sessions.find(item => item.id === id) ?? (bootstrap.session?.id === id ? bootstrap.session : undefined);
    if (!session) return;
    epoch++;
    activeId = id;
    let state = states.get(id);
    if (!state) {
      state = { session, events: [], total: 0, revision: -1, detailVersion: 0, hasMore: false, diagnostics: [], expanded: new Set(), query: "", filter: "all", view: "ledger", follow: true, scrollTop: 0, loaded: false };
      states.set(id, state);
    } else { states.delete(id); states.set(id, state); }
    // 阅读状态与详情都使用有界缓存，避免打开大量历史聊天后常驻增长。
    while (states.size > 4) states.delete(states.keys().next().value!);
    search.value = state.query;
    filter.value = state.filter;
    sessionSelect.value = id;
    clearError();
    renderContent();
    if (!state.loaded || state.follow) void loadTimeline("latest", true);
    else ensureDetails();
  }

  async function loadTimeline(edge: "latest" | "older", explicit = false): Promise<void> {
    const state = current();
    if (disposed || !state || document.hidden || (!explicit && !state.follow) || timelinePending.has(epoch)) return;
    const token = epoch, id = activeId;
    timelinePending.add(token);
    updateChrome();
    try {
      const data = await client.readTimeline(id, edge === "older" ? state.nextBefore : undefined, edge === "older" ? 80 : 100);
      if (disposed || token !== epoch || document.hidden) return;
      if (data.session.id !== id) throw new Error("返回记录与当前聊天不匹配，已停止展示。");
      const transition = reconcileTimelineWindow(state, data, edge);
      if (transition.sourceChanged) {
        epoch++;
        state.generation = data.generation;
        state.revision = -1;
        state.detailVersion++;
        state.events = [];
        state.loaded = false;
        state.total = 0;
        state.hasMore = false;
        state.nextBefore = undefined;
        state.diagnostics = [];
        state.expanded.clear();
        state.selectedId = undefined;
        state.scrollTop = 0;
        invalidateSessionDetails(id);
        renderContent();
        // 刚收到的可能是旧游标对应的页；换源后一律重新请求最新窗口。
        void loadTimeline("latest", true);
        return;
      }
      const changed = edge === "older" || explicit || !state.loaded || data.revision !== state.revision;
      if (transition.detailsChanged) {
        state.detailVersion++;
        invalidateSessionDetails(id);
      }
      state.generation = data.generation;
      state.session = data.session;
      state.total = data.total;
      state.observedAt = Date.now();
      clearError();
      if (changed) {
        state.events = transition.events;
        state.revision = data.revision;
        state.hasMore = data.hasMore;
        state.nextBefore = data.nextBefore;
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

  function renderContent(prepend = false): void {
    const state = current();
    const oldTop = viewport.scrollTop, oldHeight = viewport.scrollHeight;
    const focused = document.activeElement instanceof HTMLElement && content.contains(document.activeElement) ? document.activeElement : undefined;
    const focusedId = focused?.closest<HTMLElement>("[data-event-id]")?.dataset.eventId;
    const focusedOnSpan = focused?.classList.contains("at-span") ?? false;
    updateChrome();
    content.replaceChildren();
    if (!state) {
      content.append(empty("尚未绑定当前聊天", "请从 Codex 当前聊天的执行轨迹入口打开面板。"));
      return;
    }
    if (!state.loaded) {
      content.append(empty("正在读取执行记录", "数据来自本机已有会话记录。"));
      return;
    }
    if (state.diagnostics.length) {
      const diagnostic = element("details", "at-diagnostics");
      diagnostic.append(element("summary", "", `${state.diagnostics.length} 项数据提示`));
      const list = element("ul");
      for (const item of state.diagnostics) list.append(element("li", "", item));
      diagnostic.append(list);
      content.append(diagnostic);
    }
    const earlier = element("div", "at-window-control");
    if (state.hasMore) {
      const button = action("加载更早的记录", () => { state.follow = false; updateChrome(); void loadTimeline("older", true); }, "at-button at-earlier");
      button.disabled = timelinePending.has(epoch);
      earlier.append(button);
    } else earlier.append(element("span", "", "已到已记录的开始"));
    if (state.total > state.events.length) earlier.append(element("span", "at-window-note", `当前窗口 ${state.events.length} 条，最多保留 ${MAX_VISIBLE_EVENTS} 条`));
    content.append(earlier);
    const events = filterEvents(state.events, state.query, state.filter);
    if (!events.length) {
      content.append(empty(state.events.length ? "没有匹配的记录" : "这条聊天尚无可显示记录", state.events.length ? "试试其他关键词或记录类型。搜索仅覆盖当前已加载窗口。" : "新的记录写入后会在跟随状态下显示。"));
    } else if (state.view === "parallel") {
      content.append(renderParallel(events));
      const selected = events.find(event => event.id === state.selectedId);
      if (selected) content.append(renderEvent(selected));
    } else {
      const ledger = element("div", "at-ledger");
      let lastTurn = "";
      const turns = new Map<string, number>();
      for (const event of events) {
        if (!turns.has(event.turnId)) turns.set(event.turnId, turns.size + 1);
        if (event.turnId !== lastTurn) {
          const divider = element("div", "at-turn");
          divider.append(element("span", "", event.turnId ? `回合 ${turns.get(event.turnId)}` : "会话记录"));
          if (event.turnId) divider.title = event.turnId;
          ledger.append(divider);
          lastTurn = event.turnId;
        }
        ledger.append(renderEvent(event));
      }
      content.append(ledger);
    }
    if (state.query || state.filter !== "all") content.append(element("p", "at-search-scope", "筛选仅覆盖当前加载的记录；已暂停自动刷新，便于阅读。"));
    if (state.follow) moveScroll(viewport.scrollHeight);
    else moveScroll(prepend ? oldTop + viewport.scrollHeight - oldHeight : state.scrollTop);
    if (focusedId) {
      const candidate = [...content.querySelectorAll<HTMLElement>("[data-event-id]")].find(node => node.dataset.eventId === focusedId && node.classList.contains(focusedOnSpan ? "at-span" : "at-event"));
      const target = focusedOnSpan ? candidate : candidate?.querySelector<HTMLButtonElement>(".at-event-trigger");
      target?.focus({ preventScroll: true });
    }
    ensureDetails();
  }

  function empty(heading: string, description: string): HTMLElement {
    const node = element("div", "at-empty");
    node.append(element("div", "at-empty-rule"), element("h2", "", heading), element("p", "", description));
    return node;
  }

  function renderEvent(event: TraceEventDTO): HTMLElement {
    const state = current()!;
    const row = element("article", `at-event at-kind-${event.kind} at-state-${event.status}${state.expanded.has(event.id) ? " is-expanded" : ""}`);
    row.dataset.eventId = event.id;
    const trigger = action("", () => toggleEvent(event), "at-event-trigger");
    trigger.setAttribute("aria-expanded", String(state.expanded.has(event.id)));
    const icon = element("span", "at-event-node", event.kind === "tool" ? "⌘" : event.kind === "user" ? "你" : event.kind === "reasoning" ? "思" : event.kind === "context" ? "↳" : "·");
    icon.setAttribute("aria-hidden", "true");
    const text = element("span", "at-event-main");
    const meta = element("span", "at-event-meta");
    meta.append(element("span", "at-kind", KIND_LABELS[event.kind]), element("span", "at-actor", event.actor || "未标记参与者"));
    if (event.toolName) meta.append(element("span", "at-tool-name", event.toolName));
    const eventTitle = element("span", "at-event-title", event.title || KIND_LABELS[event.kind]);
    text.append(meta, eventTitle);
    if (event.preview) text.append(element("span", "at-preview", event.preview.slice(0, 500)));
    const timing = element("span", "at-event-timing");
    const stamp = element("time", "at-timestamp", clock(event.timestamp));
    stamp.dateTime = event.timestamp;
    stamp.title = event.timestamp;
    timing.append(stamp, element("span", `at-event-status at-status-${event.status}`, STATUS_LABELS[event.status]));
    const span = eventSpan(event);
    if (span?.durationMs !== undefined) timing.append(element("span", "at-duration", formatDuration(span.durationMs)));
    if (event.truncated) text.append(element("span", "at-integrity", "记录已截断"));
    if (event.childSessionIds?.length) text.append(element("span", "at-integrity", `关联 ${event.childSessionIds.length} 个子会话`));
    trigger.append(icon, text, timing, element("span", "at-chevron", state.expanded.has(event.id) ? "−" : "+"));
    row.append(trigger);
    if (state.expanded.has(event.id)) row.append(renderDetail(event));
    return row;
  }

  function toggleEvent(event: TraceEventDTO): void {
    const state = current()!;
    state.follow = false;
    if (state.expanded.has(event.id)) state.expanded.delete(event.id);
    else {
      state.expanded.add(event.id);
      while (state.expanded.size > DETAIL_LIMIT) state.expanded.delete(state.expanded.values().next().value!);
    }
    state.selectedId = event.id;
    renderContent();
  }

  function renderDetail(event: TraceEventDTO): HTMLElement {
    const node = element("div", "at-detail");
    const cacheKey = key(activeId, event.id);
    const detail = details.get(cacheKey);
    const error = detailErrors.get(cacheKey);
    const facts = element("div", "at-detail-facts");
    facts.append(element("span", "", event.callId ? `调用 ${event.callId}` : `记录 ${event.id}`), element("span", "", formatDuration(eventSpan(event)?.durationMs)));
    node.append(facts);
    if (event.childSessionIds?.length) {
      const children = element("div", "at-child-links");
      children.append(element("span", "", "关联子会话"));
      for (const id of event.childSessionIds) {
        const known = sessions.find(session => session.id === id);
        if (bootstrap?.canSelectSession && known) children.append(action(known.agentName || known.title || id, () => activate(id), "at-child-link"));
        else children.append(element("code", "", id));
      }
      node.append(children);
    }
    if (!detail) {
      node.append(element("p", "at-detail-loading", error ? `详情读取失败：${error}` : "正在按需读取详情…"));
      if (error) node.append(action("重新读取详情", () => { detailErrors.delete(cacheKey); ensureDetails(); }, "at-button"));
      return node;
    }
    if (detail.input !== undefined) node.append(payload("输入参数", detail.input, true));
    if (detail.output !== undefined) node.append(payload("返回结果", detail.output, true));
    if (detail.input === undefined && detail.output === undefined) node.append(payload(event.kind === "reasoning" ? "已记录的推理摘要" : "记录内容", event.preview, true));
    const refs = element("div", "at-raw-refs", event.rawRefs.length ? event.rawRefs.map(ref => `第 ${ref.line} 行 ${ref.recordType}`).join("；") : "此事件未提供原始行引用");
    node.append(refs, payload("原始结构", detail.raw, false));
    return node;
  }

  function payload(label: string, value: unknown, open: boolean): HTMLElement {
    const section = element("details", "at-payload");
    section.open = open;
    section.append(element("summary", "", label));
    const text = stringify(value);
    const pre = element("pre", "at-code");
    const shown = text.slice(0, TEXT_LIMIT);
    const looksLikeDiff = /^(@@|\*\*\* (Begin Patch|Update File|Add File|Delete File)|diff --git|--- |\+\+\+ )/m.test(shown);
    if (looksLikeDiff) {
      pre.classList.add("at-diff");
      for (const line of shown.split("\n")) {
        pre.append(element("span", line.startsWith("+") && !line.startsWith("+++") ? "at-diff-add" : line.startsWith("-") && !line.startsWith("---") ? "at-diff-remove" : /^(?:@@|\*\*\*|diff --git|--- |\+\+\+ )/.test(line) ? "at-diff-header" : "", line));
      }
    } else pre.textContent = shown;
    section.append(pre);
    if (text.length > TEXT_LIMIT) section.append(element("p", "at-truncation", `为保持面板轻量，此处显示前 ${TEXT_LIMIT.toLocaleString()} 个字符，原记录更长。`));
    return section;
  }

  function ensureDetails(): void {
    const state = current();
    if (!state || disposed || document.hidden) return;
    for (const eventId of state.expanded) {
      const cacheKey = key(activeId, eventId);
      if (details.has(cacheKey) || detailPending.has(cacheKey) || detailErrors.has(cacheKey) || detailPending.size >= DETAIL_LIMIT) continue;
      const id = activeId, token = epoch, version = state.detailVersion, requestId = ++detailSerial;
      detailPending.set(cacheKey, requestId);
      void client.readDetail(id, eventId).then(detail => {
        if (disposed || token !== epoch || version !== state.detailVersion || !state.expanded.has(eventId)) return;
        if (detail.event.sessionId !== id || detail.event.id !== eventId) throw new Error("详情与所选事件不匹配。");
        details.delete(cacheKey);
        details.set(cacheKey, detail);
        while (details.size > DETAIL_LIMIT) details.delete(details.keys().next().value!);
      }).catch(error => {
        if (!disposed && token === epoch && version === state.detailVersion && state.expanded.has(eventId)) {
          detailErrors.set(cacheKey, message(error));
          while (detailErrors.size > DETAIL_LIMIT) detailErrors.delete(detailErrors.keys().next().value!);
        }
      }).finally(() => {
        if (detailPending.get(cacheKey) === requestId) detailPending.delete(cacheKey);
        if (!disposed && token === epoch && !document.hidden) renderContent();
        else if (!disposed && !document.hidden) ensureDetails();
      });
    }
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
        const bar = action("", () => {
          const state = current()!;
          state.selectedId = span.event.id;
          state.follow = false;
          state.expanded.add(span.event.id);
          while (state.expanded.size > DETAIL_LIMIT) state.expanded.delete(state.expanded.values().next().value!);
          renderContent();
        }, `at-span at-span-${span.event.kind} at-status-${span.event.status}${span.end === undefined ? " at-span-point" : ""}${current()!.selectedId === span.event.id ? " is-selected" : ""}`);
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
    if (!current()!.selectedId) area.append(element("p", "at-parallel-empty", "选择一个步骤，展开参数、结果和原始记录。"));
    return area;
  }

  function onVisibility(): void {
    if (!document.hidden && current()?.loaded) renderContent();
    else updateChrome();
    if (!document.hidden) {
      if (current()?.follow) void loadTimeline("latest");
      ensureDetails();
    }
  }
  document.addEventListener("visibilitychange", onVisibility);
  const timer = setInterval(() => { if (!disposed && !document.hidden && current()?.follow) void loadTimeline("latest"); }, 1000);

  void (async () => {
    try {
      const initial = await client.bootstrap();
      if (disposed) return;
      bootstrap = initial;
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
      if (selected) activate(selected.id);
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
    epoch++;
    clearInterval(timer);
    if (queryTimer) clearTimeout(queryTimer);
    document.removeEventListener("visibilitychange", onVisibility);
    viewport.removeEventListener("scroll", onScroll);
    details.clear();
    states.clear();
    client.dispose();
    root.replaceChildren();
    root.classList.remove("at-root");
  };
}
