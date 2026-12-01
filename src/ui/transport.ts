import { VERSION } from "../core/version.js";
import { App, PostMessageTransport, applyDocumentTheme, applyHostStyleVariables, applyHostFonts } from "@modelcontextprotocol/ext-apps";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { BootstrapDTO, SessionSummary, TimelineDTO, TraceClient, TraceDetailDTO, UpdateInfoDTO, UpdateJobDTO } from "../core/contracts.js";

function unwrap<T>(result: { isError?: boolean; content?: unknown; structuredContent?: unknown }): T {
  if (result.isError) {
    const blocks = result.content as Array<{ text?: string }> | undefined;
    throw new Error(blocks?.map(block => block.text ?? "").join("\n") || "读取轨迹失败。");
  }
  if (!result.structuredContent) throw new Error("插件未返回可显示的数据。");
  return result.structuredContent as T;
}

/** 原生模式通过 MCP Apps 宿主桥读数；UI 不读日志路径，也不自行认定当前聊天身份。 */
export class NativeTraceClient implements TraceClient {
  private token = "";
  private initial?: BootstrapDTO;
  private disposed = false;
  private closeView?: () => void;
  private ready: Promise<void>;
  private readonly requests = new Set<AbortController>();
  private initialTimer?: ReturnType<typeof setTimeout>;
  private settleInitial?: () => void;
  private hostTearingDown = false;
  private bridgeClosed = false;
  constructor(private readonly app = new App({ name: "Agentus Trace", version: VERSION }), private readonly bridge: Transport = new PostMessageTransport(window.parent, window.parent)) {
    let resultReceived: (() => void) | undefined;
    const initialResult = new Promise<void>(resolve => { resultReceived = resolve; this.settleInitial = resolve; });
    // 先注册处理器再连接，接住宿主打开入口时返回的初始绑定令牌。
    this.app.ontoolresult = result => {
      if (this.disposed || result.isError) return;
      const binding = result._meta?.binding as { token?: string } | undefined;
      if (binding?.token) {
        this.token = binding.token;
        this.initial = result.structuredContent as unknown as BootstrapDTO;
        resultReceived?.();
      }
    };
    // 使用官方桥提供的主题、字体与颜色变量，不依赖桌面客户端的内部 DOM。
    this.app.addEventListener("hostcontextchanged", context => {
      if (this.disposed) return;
      if (context.theme) applyDocumentTheme(context.theme);
      if (context.styles?.variables) applyHostStyleVariables(context.styles.variables);
      if (context.styles?.css?.fonts) applyHostFonts(context.styles.css.fonts);
    });
    this.app.onteardown = async () => {
      // 宿主还要接收teardown响应，不能在返回{}之前关闭同一条桥。
      this.hostTearingDown = true;
      try { this.closeView?.(); } finally { this.dispose(); this.hostTearingDown = false; }
      return {};
    };
    this.ready = (async () => {
      await this.app.connect(this.bridge);
      if (this.disposed) return;
      const context = this.app.getHostContext();
      if (context?.theme) applyDocumentTheme(context.theme);
      if (context?.styles?.variables) applyHostStyleVariables(context.styles.variables);
      if (context?.styles?.css?.fonts) applyHostFonts(context.styles.css.fonts);
      // 有些宿主只发送资源，不转发首次工具结果；在UI桥上直接调用，不经过模型。
      await Promise.race([initialResult, new Promise<void>(resolve => { this.initialTimer = setTimeout(resolve, 600); })]);
      clearTimeout(this.initialTimer); this.initialTimer = undefined;
      if (this.disposed) return;
      if (!this.token) {
        const result = await this.request("trace_open", {});
        const dto = unwrap<BootstrapDTO>(result);
        const binding = result._meta?.binding as { token?: string } | undefined;
        if (!binding?.token) throw new Error("宿主没有完成当前聊天的绑定。");
        this.token = binding.token; this.initial = dto;
      }
    })().catch(error => { if (!this.disposed) throw error; });
  }
  setTeardown(callback: () => void): void { this.closeView = callback; }
  async bootstrap(): Promise<BootstrapDTO> {
    if (this.disposed) throw new Error("面板已关闭。");
    await this.ready;
    if (this.disposed) throw new Error("面板已关闭。");
    if (!this.initial) throw new Error("无法获得当前聊天，请重新打开插件入口。");
    return this.initial;
  }
  async listSessions(): Promise<SessionSummary[]> {
    const initial = await this.bootstrap();
    return initial.session ? [initial.session] : [];
  }
  // 参数始终带回当前面板令牌；可读会话范围由服务端绑定和父子链检查决定。
  private async request(name: string, args: Record<string, unknown>) {
    if (this.disposed) throw new Error("面板已关闭。");
    const controller = new AbortController(); this.requests.add(controller);
    try {
      const result = await this.app.callServerTool({ name, arguments: args }, { signal: controller.signal });
      if (this.disposed) throw new Error("面板已关闭。");
      return result;
    } finally { this.requests.delete(controller); }
  }
  private async call<T>(name: string, args: Record<string, unknown>): Promise<T> {
    if (this.disposed) throw new Error("面板已关闭。");
    await this.ready;
    return unwrap<T>(await this.request(name, { ...args, token: this.token }));
  }
  readTimeline(sessionId: string, before?: number, limit?: number, sinceRevision?: number): Promise<TimelineDTO> {
    return this.call("trace_timeline", { sessionId, before, limit, sinceRevision });
  }
  readDetail(sessionId: string, eventId: string): Promise<TraceDetailDTO> {
    return this.call("trace_detail", { sessionId, eventId });
  }
  startUpdate(version: string): Promise<UpdateJobDTO> { return this.call("trace_install_update", { value: version }); }
  updateStatus(id: string): Promise<UpdateJobDTO> { return this.call("trace_update_status", { value: id }); }
  checkUpdate(): Promise<UpdateInfoDTO> { return this.call("trace_check_update", {}); }
  dispose(): void {
    if (!this.disposed) {
      this.disposed = true;
      clearTimeout(this.initialTimer); this.initialTimer = undefined;
      this.settleInitial?.(); this.settleInitial = undefined;
      for (const request of this.requests) request.abort();
      this.requests.clear(); this.token = ""; this.initial = undefined;
    }
    // pagehide可主动断桥；host teardown时先保留桥以便SDK回送确认，再由宿主销毁iframe。
    if (!this.hostTearingDown && !this.bridgeClosed) { this.bridgeClosed = true; void this.bridge.close().catch(() => {}); }
  }
}

/** 预览发送用户明确选择的 sessionId；片段令牌负责授权，不负责自动跟随桌面。 */
export class PreviewTraceClient implements TraceClient {
  private readonly token = decodeURIComponent(location.hash.slice(1));
  private readonly requests = new Set<AbortController>();
  private disposed = false;
  private async get<T>(path: string, query: Record<string, unknown> = {}): Promise<T> {
    if (this.disposed) throw new Error("面板已关闭。");
    const url = new URL(path, location.href);
    for (const [key, value] of Object.entries(query)) if (value !== undefined) url.searchParams.set(key, String(value));
    const controller = new AbortController(); this.requests.add(controller);
    try {
      const response = await fetch(url, { headers: { "X-Agentus-Token": this.token }, signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "读取轨迹失败。");
      return data as T;
    } finally { this.requests.delete(controller); }
  }
  checkUpdate(): Promise<UpdateInfoDTO> { return this.get("/api/update"); }
  bootstrap(): Promise<BootstrapDTO> { return this.get("/api/bootstrap"); }
  listSessions(): Promise<SessionSummary[]> { return this.get("/api/sessions"); }
  readTimeline(sessionId: string, before?: number, limit?: number, sinceRevision?: number): Promise<TimelineDTO> {
    return this.get("/api/timeline", { sessionId, before, limit, sinceRevision });
  }
  readDetail(sessionId: string, eventId: string): Promise<TraceDetailDTO> {
    return this.get("/api/detail", { sessionId, eventId });
  }
  dispose(): void {
    this.disposed = true;
    // 只取消面板网络请求，不取消 Codex 任务或终止工具进程。
    for (const request of this.requests) request.abort();
    this.requests.clear();
  }
}
