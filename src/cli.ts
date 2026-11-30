#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CodexSessionRepository } from "./adapters/codex/session-repository.js";
import { TraceService } from "./reader/trace-service.js";
import { createTraceServer } from "./host/codex/mcp-server.js";
import { startPreviewServer } from "./host/codex/preview-server.js";
import { DemoReader } from "./demo.js";

async function main(): Promise<void> {
  const { values } = parseArgs({ options: {
    preview: { type: "boolean", default: false }, demo: { type: "boolean", default: false },
    session: { type: "string" }, port: { type: "string" }, home: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  } });
  if (values.help) {
    console.log("Agentus Trace 0.1.0\n\n默认：MCP stdio 插件服务\n--preview        启动本地预览\n--demo           使用合成演示数据\n--session <id>   预览指定聊天\n--home <path>    指定 Codex 数据目录\n--port <port>    预览端口（默认 4617；0 为自动分配）");
    return;
  }
  const reader = values.demo ? new DemoReader() : new TraceService(new CodexSessionRepository(values.home));
  const html = await readFile(new URL("./viewer.html", import.meta.url), "utf8");
  if (values.preview) {
    const port = values.port === undefined ? undefined : Number(values.port);
    if (port !== undefined && (!Number.isInteger(port) || port < 0 || port > 65535)) throw new Error("端口必须在 0 到 65535 之间。");
    const preview = await startPreviewServer(reader, html, { port, demo: values.demo, sessionId: values.session });
    console.log("Agentus Trace " + (values.demo ? "合成演示" : "本地预览"));
    console.log(preview.url);
    console.log("仅监听 127.0.0.1；按 Ctrl+C 停止。此页面不是原生插件入口验证。");
    const stop = () => { preview.server.close(); reader.dispose(); process.exit(0); };
    process.once("SIGINT", stop); process.once("SIGTERM", stop);
  } else {
    const server = createTraceServer(reader, html);
    process.once("SIGTERM", () => { reader.dispose(); void server.close(); });
    await server.connect(new StdioServerTransport());
    process.stdin.once("end", () => reader.dispose());
  }
}
main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
