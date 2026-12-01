import { startUpdateJob, readUpdateJob } from "../../updates/jobs.js";
import { checkRelease } from "../../updates/releases.js";
import { VERSION } from "../../core/version.js";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { SessionSummary, TimelineDTO, TraceDetailDTO } from "../../core/contracts.js";

export const VIEW_URI = "ui://agentus-trace/viewer.html";
export interface TraceReader {
  readTimeline(id: string, before?: number, limit?: number, sinceRevision?: number): Promise<TimelineDTO>;
  readDetail(id: string, eventId: string): Promise<TraceDetailDTO>;
  isRelatedTo?(rootId: string, id: string): Promise<boolean>;
}
type Meta = Record<string, unknown> | undefined;
interface Scope { threadId: string; token: string; }

/** 身份来自宿主元数据；UI只能带回已绑定的能力令牌，不能任意指定另一个聊天。 */
export class ConversationBindings {
  private readonly scopes = new Map<string, Scope>();
  // 首次绑定只接受宿主注入的 threadId，随机令牌由此固定其可读根会话。
  open(meta: Meta): Scope {
    const threadId = typeof meta?.threadId === "string" ? meta.threadId : undefined;
    if (!threadId) throw new Error("宿主未提供当前聊天 ID。请在 Codex 聊天内打开“执行轨迹”，或先使用明确标注的本地预览。");
    const scope = { threadId, token: randomUUID() };
    this.scopes.set(scope.token, scope);
    if (this.scopes.size > 64) this.scopes.delete(this.scopes.keys().next().value!);
    return scope;
  }
  // UI 携带已有令牌续读；宿主再次提供 threadId 时交叉核验，拒绝把 A 的令牌用于 B。
  require(token: string, meta: Meta): Scope {
    const scope = this.scopes.get(token);
    if (!scope) throw new Error("轨迹面板绑定已失效，请重新打开面板。");
    if (typeof meta?.threadId === "string" && meta.threadId !== scope.threadId) {
      throw new Error("聊天身份不匹配，已拒绝读取其他聊天。");
    }
    return scope;
  }
}

export function createTraceServer(reader: TraceReader, html: string): McpServer {
  const server = new McpServer({ name: "agentus-trace", version: VERSION });
  const bindings = new ConversationBindings();
  const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true };
  server.registerResource("Agent 执行轨迹", VIEW_URI, { mimeType: "text/html;profile=mcp-app" }, async () => ({
    contents: [{ uri: VIEW_URI, mimeType: "text/html;profile=mcp-app", text: html,
      _meta: { ui: { prefersBorder: false }, "openai/ui": { preferredDisplayMode: "fullscreen", availableDisplayModes: ["fullscreen"] } } }],
  }));
  const errorResult = (error: unknown) => ({
    isError: true, content: [{ type: "text" as const, text: error instanceof Error ? error.message : "读取轨迹失败。" }],
  });
  // 前端子任务按钮不是授权依据；服务端仍须验证它属于已绑定根会话的明确父子链。
  async function select(scope: Scope, requested?: string): Promise<string> {
    if (!requested || requested === scope.threadId) return scope.threadId;
    if (await reader.isRelatedTo?.(scope.threadId, requested)) return requested;
    throw new Error("该会话不属于当前聊天或其明确关联的子任务。");
  }
  // app-only 工具直接供面板调用；刷新不发送新用户消息，也不让模型代为读数。
  server.registerTool("trace_open", {
    title: "Agent 执行轨迹", description: "在当前聊天旁边查看用户提问、Agent 消息、工具调用和执行结果。",
    inputSchema: {}, annotations,
    _meta: {
      ui: { resourceUri: VIEW_URI, visibility: ["app"] },
      "ui/resourceUri": VIEW_URI,
      "openai/outputTemplate": VIEW_URI,
      "openai/ui": { entrypoints: [{ type: "thread" }] },
    },
  }, async (_args, extra) => {
    try {
      const scope = bindings.open(extra._meta);
      // 入口先打开UI；文件不存在/身份不匹配等读取错误由面板呈现，不阻塞入口。
      const session: SessionSummary = { id: scope.threadId, title: "当前 Codex 聊天", cwd: "", startedAt: "", updatedAt: "" };
      return { content: [], structuredContent: {
        version: VERSION, session, mode: "native", canSelectSession: false,
      }, _meta: { binding: scope } };
    } catch (error) { return errorResult(error); }
  });
  // 后续每个入口先验令牌与会话边界，再进入 Service 和只读 DAO。
  const common = { token: z.string().min(1), sessionId: z.string().optional() };
  server.registerTool("trace_timeline", {
    title: "读取轨迹", description: "读取当前绑定聊天的有限轨迹，供面板刷新和历史分页。",
    inputSchema: { ...common, before: z.number().int().nonnegative().optional(), limit: z.number().int().min(1).max(300).optional(), sinceRevision: z.number().int().min(-1).optional() },
    annotations, _meta: { ui: { visibility: ["app"] } },
  }, async (args, extra) => {
    try {
      const scope = bindings.require(args.token, extra._meta);
      const dto = await reader.readTimeline(await select(scope, args.sessionId), args.before, args.limit, args.sinceRevision);
      return { content: [], structuredContent: { ...dto } };
    } catch (error) { return errorResult(error); }
  });
  server.registerTool("trace_detail", {
    title: "查看步骤详情", description: "按需读取工具参数、结果和该步骤保留的原始记录。",
    inputSchema: { ...common, eventId: z.string().min(1) }, annotations,
    _meta: { ui: { visibility: ["app"] } },
  }, async (args, extra) => {
    try {
      const scope = bindings.require(args.token, extra._meta);
      const dto = await reader.readDetail(await select(scope, args.sessionId), args.eventId);
      return { content: [], structuredContent: { ...dto } };
    } catch (error) { return errorResult(error); }
  });
  server.registerTool("trace_check_update", {
    title: "检查插件更新", description: "用户点击后查询本插件的GitHub发行版本，仅返回版本和更新命令。",
    inputSchema: { token: z.string().min(1) }, annotations: { ...annotations, openWorldHint: true },
    _meta: { ui: { visibility: ["app"] } },
  }, async (args, extra) => {
    try {
      bindings.require(args.token, extra._meta);
      const dto = await checkRelease(undefined, fetch, extra.signal);
      return { content: [], structuredContent: { ...dto } };
    } catch (error) { return errorResult(error); }
  });
  // 自更新是用户显式点击的维护写操作，和只读聊天工具分开声明。
  for (const install of [true, false]) server.registerTool(install ? "trace_install_update" : "trace_update_status", {
    title: install ? "更新Agent执行轨迹" : "读取更新进度",
    inputSchema: { token: z.string().min(1), value: z.string().min(1).max(80) },
    annotations: { readOnlyHint: !install, destructiveHint: false, openWorldHint: install, idempotentHint: !install },
    _meta: { ui: { visibility: ["app"] } },
  }, async (args, extra) => {
    try { bindings.require(args.token, extra._meta); const dto = install ? await startUpdateJob(args.value) : await readUpdateJob(args.value); return { content: [], structuredContent: { ...dto } }; }
    catch (error) { return errorResult(error); }
  });
  return server;
}
