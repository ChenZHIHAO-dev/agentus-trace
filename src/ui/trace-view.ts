import type { TraceEventDTO } from "../core/contracts.js";
import { action, element, icon } from "./dom.js";
import { groupTurns, traceBlocks } from "./view-model.js";

interface TraceViewOptions {
  collapsed: Set<string>; groups: Map<string, boolean>; selectedId?: string; rangeIds?: string[];
  filtering: boolean; interacted: () => void; renderEvent: (event: TraceEventDTO) => HTMLElement; changed: () => void;
}

/** 展示只折叠相邻记录，不重排、不将相邻工具冒充同一次模型请求。 */
export function renderTrace(events: TraceEventDTO[], options: TraceViewOptions): HTMLElement {
  const ledger = element("div", "at-ledger");
  const selected = new Set([...(options.rangeIds ?? []), ...(options.selectedId ? [options.selectedId] : [])]);
  for (const turn of groupTurns(events)) {
    const collapsed = options.collapsed.has(turn.scopeId) && !options.filtering && !turn.events.some(e => selected.has(e.id));
    const divider = action("", () => {
      if (collapsed) options.collapsed.delete(turn.scopeId); else options.collapsed.add(turn.scopeId);
      options.changed();
    }, "at-turn");
    const name = turn.number === undefined ? "会话上下文 / 未标识回合" : `第 ${turn.number} 回合${turn.continued ? " · 续记" : ""}`;
    const tools = turn.events.filter(e => e.kind === "tool" && e.callId).length;
    divider.append(icon(collapsed ? "chevron-right" : "chevron-down"), element("span", "", name), element("span", "at-turn-count", `${turn.events.length} 条 · ${tools} 次工具（窗口内）`));
    divider.dataset.turnStart = turn.events[0]!.id;
    divider.title = `Codex回合ID：${turn.id}。续记保留迟到事件的位置；编号不随分页变化。`;
    divider.setAttribute("aria-expanded", String(!collapsed)); ledger.append(divider);
    if (collapsed) continue;
    for (const block of traceBlocks(turn.events)) {
      if (block.kind === "event" || block.kind === "tools" && block.events.length === 1) {
        ledger.append(options.renderEvent(block.events[0]!)); continue;
      }
      const node = element("details", "at-trace-group at-trace-" + block.kind);
      node.dataset.groupId = block.id;
      const focused = block.events.some(e => selected.has(e.id));
      const failed = block.events.filter(e => e.status === "failed").length;
      const pending = block.events.filter(e => e.kind === "tool" && (e.status === "running" || e.toolCallRecorded && !e.toolResultRecorded)).length;
      const attention = failed > 0 || pending > 0 || block.events.some(e => e.status === "cancelled");
      node.open = focused || options.filtering || (options.groups.get(block.id) ?? (block.kind === "tools" && (block.events.length <= 3 || attention)));
      const summary = element("summary", "at-trace-summary"); summary.dataset.traceGroup = block.id;
      const label = block.kind === "tools" ? `${block.events.length} 次连续工具调用` : `${block.events.length} 条辅助记录`;
      const names = [...new Set(block.events.map(e => e.toolName || e.title))];
      summary.append(icon("chevron-right"), element("span", "at-trace-label", label), element("span", "at-trace-names", names.slice(0, 3).join("、") + (names.length > 3 ? "…" : "")));
      if (failed || pending) summary.append(element("span", "at-trace-count" + (failed ? " is-failed" : ""), [failed ? `${failed} 失败` : "", pending ? `${pending} 未结束` : ""].filter(Boolean).join(" · ")));
      summary.title = block.kind === "tools" ? "相邻工具的阅读分组；不表示串行、并行或同一次模型请求。" : "上下文、用量与系统信息；展开后仍可查看每条原始记录。";
      summary.addEventListener("click", event => {
        event.preventDefault(); node.open = !node.open; options.groups.set(block.id, node.open); options.interacted();
        while (options.groups.size > 256) options.groups.delete(options.groups.keys().next().value!);
      });
      const body = element("div", "at-trace-body");
      for (const event of block.events) body.append(options.renderEvent(event));
      node.append(summary, body); ledger.append(node);
    }
  }
  return ledger;
}
