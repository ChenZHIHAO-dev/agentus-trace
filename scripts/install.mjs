import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("../", import.meta.url));
const marketplace = path.join(root, ".local", "install-marketplace");
const plugin = path.join(marketplace, "plugins", "agentus-trace");
const prepareOnly = process.argv.includes("--prepare-only");
for (const file of ["server.mjs", "viewer.html", "THIRD_PARTY_LICENSES.txt"]) {
  try { await readFile(path.join(root, "dist", file)); } catch { throw new Error("请先运行 npm run build。"); }
}
await mkdir(path.join(plugin, ".codex-plugin"), { recursive: true });
await mkdir(path.join(plugin, "dist"), { recursive: true });
await mkdir(path.join(marketplace, ".agents", "plugins"), { recursive: true });
for (const file of ["server.mjs", "viewer.html", "THIRD_PARTY_LICENSES.txt"]) {
  await copyFile(path.join(root, "dist", file), path.join(plugin, "dist", file));
}
// 只复制可公开的说明和配图；不递归复制项目，避免带入本地指令或真实会话。
for (const file of ["LICENSE", "README.md", "README.en.md", "CHANGELOG.md", "THIRD_PARTY_NOTICES.md", "docs/USAGE.md", "docs/DEVELOPMENT.md", "docs/media/demo-timeline.png", "docs/media/demo-details.png", "docs/media/native-entry-home.png", "docs/media/native-entry-menu.png", "docs/media/demo-selection.png"]) {
  const target = path.join(plugin, file);
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(path.join(root, file), target);
}
await copyFile(path.join(root, ".codex-plugin", "plugin.json"), path.join(plugin, ".codex-plugin", "plugin.json"));
const mcp = JSON.parse(await readFile(path.join(root, ".mcp.json"), "utf8"));
// GUI应用的PATH可能不含nvm/brew；安装副本使用执行安装命令的真实Node路径。
mcp.mcpServers.agentus_trace.command = process.execPath;
await writeFile(path.join(plugin, ".mcp.json"), JSON.stringify(mcp, null, 2) + "\n");
const catalog = { name: "agentus-local", plugins: [{
  name: "agentus-trace", source: { source: "local", path: "./plugins/agentus-trace" },
  policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" }, category: "Productivity",
}] };
await writeFile(path.join(marketplace, ".agents/plugins/marketplace.json"), JSON.stringify(catalog, null, 2) + "\n");
console.log("已生成干净的安装包（不包含私有规划、AGENTS或真实日志）。");
if (!prepareOnly) {
  for (const args of [["plugin", "marketplace", "add", marketplace, "--json"], ["plugin", "add", "agentus-trace@agentus-local", "--json"]]) {
    const result = spawnSync("codex", args, { stdio: "inherit", windowsHide: true });
    if (result.error || result.status !== 0) {
      throw new Error("Codex CLI安装未完成。确认 codex --version 可用后重试；生成的本地安装包已保留。");
    }
  }
  console.log("插件已安装。待运行任务结束后再重启桌面：目标聊天 → 右侧新建标签页 →“打开”旁⋯ →“执行轨迹”。");
  console.log("首次安装的宿主入口是否可热更新取决于桌面版本；安装成功不代表原生入口已人工验收。");
} else console.log("仅准备安装包，没有修改 Codex 插件设置。");
