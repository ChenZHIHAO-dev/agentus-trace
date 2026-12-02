import { findCodex } from "./install-support.mjs";
import { readFile, readdir, rm, lstat, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

async function exists(file) { try { await lstat(file); return true; } catch(error) { if(error.code === "ENOENT") return false; throw error; } }
/** 只卸载本插件；CLI管理缓存/登记，自有固定目录删除前验证路径与所有权。 */
export async function uninstall({ home = process.env.CODEX_HOME || path.join(homedir(), ".codex"), codex } = {}) {
  home = path.resolve(home);
  const own = path.join(home, "agentus-trace"), cache = path.join(home, "plugins/cache/agentus-local/agentus-trace");
  const cli = findCodex({ explicit: codex });
  const call = args => {
    const result = spawnSync(cli.command, [...cli.args, "plugin", ...args, "--json"], { encoding: "utf8", windowsHide: true, timeout: 30000, env: { ...process.env, CODEX_HOME: home } });
    if (result.error || result.status !== 0) throw new Error(result.error?.message || (result.stderr || result.stdout).trim());
    return JSON.parse(result.stdout);
  };
  console.log("[1/4] 🔎 检查本插件安装范围");
  const markets = call(["marketplace", "list"]).marketplaces ?? [];
  const registered = markets.find(m => m.name === "agentus-local");
  if (registered) {
    const catalog = JSON.parse(await readFile(path.join(registered.root, ".agents/plugins/marketplace.json"), "utf8"));
    if (catalog.name !== "agentus-local" || catalog.plugins?.length !== 1 || catalog.plugins[0].name !== "agentus-trace") throw new Error("agentus-local含其他来源，未自动移除；请在插件管理中检查。");
  }
  if (await exists(own)) {
    if ((await lstat(own)).isSymbolicLink() || await realpath(own) !== path.join(await realpath(home), "agentus-trace")) throw new Error("固定目录路径边界不符，未删除。");
    const manifest = JSON.parse(await readFile(path.join(own, "marketplace/plugins/agentus-trace/.codex-plugin/plugin.json"), "utf8"));
    if (manifest.name !== "agentus-trace") throw new Error("固定目录所有权不符，未删除。");
  }
  const statusFile = path.join(own, "update-status.json");
  if (await exists(statusFile)) {
    const status = JSON.parse(await readFile(statusFile, "utf8"));
    let alive = false; if (status.state === "running" && status.pid) { try { process.kill(status.pid, 0); alive = true; } catch {} }
    if (alive) throw new Error("插件更新正在进行，请等更新结束后再卸载。");
  }
  console.log("[2/4] 🔌 通过Codex CLI卸载插件和缓存");
  if (registered || await exists(cache)) call(["remove", "agentus-trace@agentus-local"]);
  console.log("[3/4] 📁 移除本插件市场和固定运行文件");
  if (registered) call(["marketplace", "remove", "agentus-local"]);
  if (await exists(own)) await rm(own, { recursive: true });
  console.log("[4/4] 🧪 验证卸载结果");
  if ((await exists(cache) && (await readdir(cache)).length) || (call(["marketplace", "list"]).marketplaces ?? []).some(m => m.name === "agentus-local") || await exists(own)) throw new Error("仍有插件缓存/登记，未完成全部卸载；待任务结束、退出桌面后重试。");
  console.log("✅ [卸载并验证成功] 已移除Agentus Trace登记、缓存和固定安装目录。\n聊天、账号、模型配置及其他插件未删除；Codex可能保留其自有的禁用状态记录。\n当前桌面可能仍加载旧进程：完整退出，等旧主进程结束，重新启动一次后再做无插件快速重开对照。");
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { parseArgs } = await import("node:util");
    const { values } = parseArgs({ options: { home: { type: "string" }, codex: { type: "string" } } });
    const location = path.dirname(fileURLToPath(import.meta.url));
    await uninstall({ home: values.home || (path.basename(location) === "agentus-trace" ? path.dirname(location) : undefined), codex: values.codex });
  } catch(error) { console.error("❌ [卸载未完成] " + error.message + "\n不会强杀进程；若文件被占用，待任务结束、完整退出桌面后，从下载包再运行dist/uninstall.mjs。"); process.exitCode = 1; }
}
