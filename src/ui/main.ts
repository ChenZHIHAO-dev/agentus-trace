import { mountTraceViewer } from "./viewer.js";
import { NativeTraceClient, PreviewTraceClient } from "./transport.js";

declare global { interface Window { __AGENTUS_PREVIEW__?: boolean; } }
const root = document.getElementById("app");
if (!root) throw new Error("缺少轨迹容器");
const client = window.__AGENTUS_PREVIEW__ ? new PreviewTraceClient() : new NativeTraceClient();
const cleanup = mountTraceViewer(root, client);
if (client instanceof NativeTraceClient) client.setTeardown(cleanup);
window.addEventListener("pagehide", cleanup, { once: true });

// 预览服务重启后令牌放在新URL片段中；同页换片段也要重新建立客户端，避免沿用旧令牌。
if (window.__AGENTUS_PREVIEW__) window.addEventListener("hashchange", () => location.reload());
