import { VERSION } from "../../core/version.js";
import { checkRelease } from "../../updates/releases.js";
import { createServer, type Server } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { BootstrapDTO, SessionSummary, TimelineDTO, TraceDetailDTO } from "../../core/contracts.js";

interface Reader {
  listSessions(): Promise<SessionSummary[]>;
  readTimeline(id: string, before?: number, limit?: number, sinceRevision?: number): Promise<TimelineDTO>;
  readDetail(id: string, eventId: string): Promise<TraceDetailDTO>;
}
/** 手动预览可明确选择本地记录，但选择结果不是桌面当前聊天的身份通知。 */
export async function startPreviewServer(reader: Reader, html: string, options: {
  port?: number; sessionId?: string; demo?: boolean;
} = {}): Promise<{ server: Server; url: string }> {
  // URL 片段令牌由页面读出并放入请求头；仅获取 HTML 不会获得日志读取权。
  const token = randomBytes(24).toString("hex");
  const page = html.replace("<head>", "<head><script>window.__AGENTUS_PREVIEW__=true;</script>");
  const server = createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "no-store");
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const json = (status: number, data: unknown) => {
      response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(data));
    };
    if (request.method !== "GET") return json(405, { error: "仅支持只读请求。" });
    const expectedHost = "127.0.0.1:" + (server.address() as { port: number }).port;
    if (request.headers.host !== expectedHost) return json(403, { error: "无效的本地访问来源。" });
    if (url.pathname === "/health") return json(200, { status: "ok", version: "0.1.0" });
    if (url.pathname === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); response.end(page); return;
    }
    // API 同时检查令牌和来源；回环监听、Host 与 Origin 校验限制其他站点读取本地内容。
    const supplied = request.headers["x-agentus-token"];
    const origin = request.headers.origin;
    if (origin && origin !== "http://" + expectedHost) return json(403, { error: "不允许跨站读取。" });
    if (typeof supplied !== "string" || Buffer.byteLength(supplied) !== Buffer.byteLength(token) ||
        !timingSafeEqual(Buffer.from(supplied), Buffer.from(token))) return json(403, { error: "预览授权已失效，请使用终端给出的完整本地地址。" });
    try {
      if (url.pathname === "/api/bootstrap") {
        let session: SessionSummary | undefined;
        if (options.sessionId) session = (await reader.readTimeline(options.sessionId, undefined, 1)).session;
        return json(200, { version: VERSION, session, mode: options.demo ? "demo" : "preview", canSelectSession: true } satisfies BootstrapDTO);
      }
      if (url.pathname === "/api/update") return json(200, await checkRelease());
      if (url.pathname === "/api/sessions") return json(200, await reader.listSessions());
      const id = url.searchParams.get("sessionId");
      if (!id) return json(400, { error: "请选择会话。" });
      if (url.pathname === "/api/timeline") {
        const before = url.searchParams.has("before") ? Number(url.searchParams.get("before")) : undefined;
        const sinceRevision = url.searchParams.has("sinceRevision") ? Number(url.searchParams.get("sinceRevision")) : undefined;
        if (sinceRevision !== undefined && (!Number.isSafeInteger(sinceRevision) || sinceRevision < -1)) return json(400, { error: "无效的版本号。" });
        const limit = url.searchParams.has("limit") ? Number(url.searchParams.get("limit")) : 100;
        if ((before !== undefined && (!Number.isSafeInteger(before) || before < 0)) || !Number.isInteger(limit) || limit < 1 || limit > 300) {
          return json(400, { error: "分页参数无效。" });
        }
        return json(200, await reader.readTimeline(id, before, limit, sinceRevision));
      }
      if (url.pathname === "/api/detail") {
        const eventId = url.searchParams.get("eventId");
        if (!eventId) return json(400, { error: "请选择步骤。" });
        return json(200, await reader.readDetail(id, eventId));
      }
      return json(404, { error: "没有这个接口。" });
    } catch (error) { json(400, { error: error instanceof Error ? error.message : "读取失败。" }); }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 4617, "127.0.0.1", () => { server.off("error", reject); resolve(); });
  });
  const address = server.address() as { port: number };
  return { server, url: "http://127.0.0.1:" + address.port + "/#" + token };
}
