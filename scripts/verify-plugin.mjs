import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

async function verify() {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const { values } = parseArgs({ options: { session: { type: "string" }, home: { type: "string" } } });
  const packageInfo = JSON.parse(await readFile(path.join(root, ".codex-plugin", "plugin.json"), "utf8"));
  const codexHome = path.resolve(values.home ?? process.env.CODEX_HOME ?? path.join(homedir(), ".codex"));
  const installed = path.join(codexHome, "plugins", "cache", "agentus-local", "agentus-trace", packageInfo.version);
  const descriptor = JSON.parse(await readFile(path.join(installed, ".mcp.json"), "utf8"));
  const launch = descriptor.mcpServers.agentus_trace;
  if ([launch.cwd, launch.command, ...launch.args].some(value => typeof value !== "string" || value.includes("${"))) {
    throw new Error("legacy安装配置包含未展开占位符；重新运行npm run plugin:install。");
  }
  const cwd = path.resolve(installed, launch.cwd);
  if (!(await stat(cwd)).isDirectory()) throw new Error("安装配置的工作目录不存在。");
  const client = new Client({ name: "agentus-local-verification", version: packageInfo.version });
  const transport = new StdioClientTransport({ command: launch.command, args: launch.args, cwd, env: { ...launch.env, CODEX_HOME: codexHome }, stderr: "pipe" });
  try {
    await client.connect(transport);
    const version = client.getServerVersion()?.version;
    if (version !== packageInfo.version) throw new Error("安装服务版本与源码不一致。");
    const entry = (await client.listTools()).tools.find(tool => tool.name === "trace_open");
    const ui = entry?._meta?.["openai/ui"];
    if (!ui?.entrypoints?.some(value => value.type === "thread")) throw new Error("没有发现聊天内轨迹入口。");
    const resource = await client.readResource({ uri: entry._meta.ui.resourceUri });
    if (resource.contents[0]?.mimeType !== "text/html;profile=mcp-app") throw new Error("轨迹资源类型不正确。");
    console.log(`✅ [验证通过] 已安装v${version}：实际配置启动成功，聊天入口和界面资源可读取。`);
    if (values.session) {
      // 这是显式ID的协议烟测；不会假装来自真实桌面的选中聊天通知。
      const opened = await client.callTool({ name: "trace_open", arguments: {}, _meta: { threadId: values.session } });
      if (opened.isError) throw new Error("模拟宿主绑定失败。");
      const token = opened._meta?.binding?.token;
      const result = await client.callTool({ name: "trace_timeline", arguments: { token, limit: 10 }, _meta: { threadId: values.session } });
      if (result.isError) throw new Error(result.content?.map(item => item.text ?? "").join("\n") || "读取失败。");
      const timeline = result.structuredContent;
      if (timeline.session.id !== values.session) throw new Error("返回聊天身份不一致。");
      console.log(`显式ID只读烟测：${timeline.events.length}条事件，来源generation=${timeline.generation}；未输出或保存正文。`);
    }
    console.log("这是独立协议验证；原生菜单点击、宿主ID实传和聊天切换仍需桌面验收。本检查不会重启桌面或影响其他任务。");
  } finally {
    await client.close();
  }

}
try { await verify(); } catch (error) {
  const message = error?.code === "ENOENT" ? "未找到完整的安装副本。请先运行node scripts/install.mjs，安装成功后再验证。" : error instanceof Error ? error.message : String(error);
  console.error("❌ [验证未通过] " + message);
  process.exitCode = 1;
}
