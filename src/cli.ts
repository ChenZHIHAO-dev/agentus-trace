#!/usr/bin/env node
import { VERSION } from "./core/version.js";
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
    console.log("Agentus Trace " + VERSION + "\n\n默认：MCP stdio 插件服务\n--preview        启动本地预览\n--demo           使用合成演示数据\n--session <id>   预览指定聊天\n--home <path>    指定 Codex 数据目录\n--port <port>    预览端口（默认 4617；0 为自动分配）");
    return;
  }
  // 装配入口统一选择数据源：演示读合成数据，真实模式由 Service 编排只读 DAO；UI 不直接读日志。
  const reader = values.demo ? new DemoReader() : new TraceService(new CodexSessionRepository(values.home));
  const html = await readFile(new URL("./viewer.html", import.meta.url), "utf8");
  if (values.preview) {
    const port = values.port === undefined ? undefined : Number(values.port);
    if (port !== undefined && (!Number.isInteger(port) || port < 0 || port > 65535)) throw new Error("端口必须在 0 到 65535 之间。");
    const preview = await startPreviewServer(reader, html, { port, demo: values.demo, sessionId: values.session });
    console.log("Agentus Trace " + (values.demo ? "合成演示" : "本地预览"));
    console.log(preview.url);
    console.log(values.demo ? "固定合成示例：未读取或监视任何真实聊天。" : "手动预览指定记录：不会跟随桌面当前选中的聊天。");
    console.log("仅监听 127.0.0.1；按 Ctrl+C 停止。原生插件请从聊天的会话视图/插件入口打开。");
    const stop = () => { preview.server.close(); reader.dispose(); process.exit(0); };
    process.once("SIGINT", stop); process.once("SIGTERM", stop);
  } else {
    // 默认模式把 stdin/stdout 留给 MCP 协议；预览地址等人读输出只在上面的预览分支打印。
    const server = createTraceServer(reader, html);
    let closing: Promise<void> | undefined;
    const stop = () => {
      if (closing) return;
      reader.dispose();
      closing = server.close().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
    };
    server.server.onclose = () => reader.dispose();
    process.once("SIGINT", stop); process.once("SIGTERM", stop);
    process.stdin.once("end", stop); process.stdin.once("close", stop);
    // 宿主先关闭接收管道时，EPIPE是预期的连接终止，不让它成为未处理异常。
    process.stdout.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "EPIPE") { console.error(error.message); process.exitCode = 1; }
      stop();
    });
    await server.connect(new StdioServerTransport());
  }
}
main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
