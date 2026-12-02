/** 轻量DOM与线性图标，供轨迹和过程视图共同使用。 */
export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
export function action(label: string, handler: () => void, className = "at-button"): HTMLButtonElement {
  const node = element("button", className, label);
  node.type = "button";
  node.addEventListener("click", handler);
  return node;
}
/** 中性线性图标；颜色、大小和按钮交互沿用宿主样式。 */
export function icon(name: string): SVGSVGElement {
  const paths: Record<string, string> = {
    alert: "M12 3 2 21h20L12 3Zm0 6v5m0 3v1",
    file: "M14 3H5v18h14V8l-5-5Zm0 0v5h5M8 12h8M8 16h6",
    edit: "m4 16 11-11 4 4L8 20H4v-4Z",
    check: "m5 12 4 4L19 6",
    terminal: "m4 6 6 6-6 6M12 18h8",
    message: "M4 4h16v13H9l-5 4V4Z",
    search: "M21 21l-4.5-4.5M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0Z",
    clock: "M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
    tokens: "M4 6c0-4 16-4 16 0s-16 4-16 0Zm0 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0",
    gauge: "M4 19a9 9 0 1 1 16 0M12 4v2M5 8l2 2M19 8l-2 2M3 14h2M19 14h2M12 16l4-5M10 19h4",
    // 通用安装/更新语义：向下箭头进入底框，独立绘制，不分发参考PNG。
    update: "M12 3v12m-5-5 5 5 5-5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",
    columns: "M8 4v16M16 4v16M4 4h16v16H4Z",
    list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
    lanes: "M3 6h9M8 12h13M3 18h13",
    fold: "M5 4l7 6 7-6M5 20l7-6 7 6",
    pause: "M8 5v14M16 5v14",
    play: "m8 5 11 7-11 7Z",
    latest: "M12 4v13m-5-5 5 5 5-5M5 21h14",
    close: "m6 6 12 12M6 18 18 6",
    copy: "M9 4h11v13H9ZM4 8v13h11",
    "chevron-left": "m15 5-7 7 7 7", "chevron-right": "m9 5 7 7-7 7", "chevron-down": "m5 9 7 7 7-7",
  };
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.7"); svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round"); svg.setAttribute("aria-hidden", "true"); svg.classList.add("at-icon");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path"); path.setAttribute("d", paths[name] || paths.list!); svg.append(path); return svg;
}
export function clock(value: string | number, seconds = true): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未记录" : date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}), hour12: false });
}

/** 圆弧按真实比例绘制；未知用量保留底环，不伪造进度。 */
export function contextRing(used?: number, capacity?: number): SVGSVGElement {
  const svg = icon("context"); svg.replaceChildren(); svg.classList.add("at-context-ring");
  const ratio = used !== undefined && Number.isFinite(used) && used >= 0 && capacity !== undefined && Number.isFinite(capacity) && capacity > 0 ? Math.min(1, used / capacity) : undefined;
  for (const foreground of [false, true]) {
    if (foreground && ratio === undefined) continue;
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    for (const [name, value] of Object.entries({ cx: "12", cy: "12", r: "9", pathLength: "100" })) circle.setAttribute(name, value);
    if (foreground) { circle.setAttribute("stroke-dasharray", `${ratio! * 100} 100`); circle.setAttribute("transform", "rotate(-90 12 12)"); circle.setAttribute("stroke-linecap", "butt"); }
    else circle.setAttribute("opacity", ".22");
    svg.append(circle);
  }
  svg.dataset.ratio = ratio === undefined ? "unknown" : String(ratio);
  return svg;
}
