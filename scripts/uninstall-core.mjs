import { findCodex } from "./install-support.mjs";
import { readFile, readdir, rm, lstat, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

async function exists(file) { try { await lstat(file); return true; } catch(error) { if(error.code === "ENOENT") return false; throw error; } }
/** 只卸载本插件；CLI管理缓存/登记，自有固定目录删除前验证路径与所有权。 */
export async function uninstall({ home = process.env.CODEX_HOME || path.join(homedir(), ".codex"), codex, waitMs = 60000, retryDelayMs = 1000 } = {}) {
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
  if (registered || await exists(cache)) {
    const deadline = Date.now() + waitMs; let notified = false;
    for (;;) {
      try { call(["remove", "agentus-trace@agentus-local"]); break; }
      catch(error) {
        if (!/os error (32|5)|sharing violation|being used|另一个程序正在使用/i.test(error.message) || Date.now() >= deadline) throw error;
        if (!notified) { console.log("⏳ 插件文件仍被桌面使用。请完整退出Codex并保持关闭；此窗口会等待最多60秒并自动继续，无需反复运行。"); notified = true; }
        await new Promise(resolve => setTimeout(resolve, retryDelayMs));
      }
    }
  }
  console.log("[3/4] 📁 移除本插件市场和固定运行文件");
  if (registered) call(["marketplace", "remove", "agentus-local"]);
  if (await exists(own)) await rm(own, { recursive: true });
  console.log("[4/4] 🧪 验证卸载结果");
  if ((await exists(cache) && (await readdir(cache)).length) || (call(["marketplace", "list"]).marketplaces ?? []).some(m => m.name === "agentus-local") || await exists(own)) throw new Error("仍有插件缓存/登记，未完成全部卸载；待任务结束、退出桌面后重试。");
  console.log("✅ [卸载并验证成功] 已移除Agentus Trace登记、缓存和固定安装目录。\n开发源码、手动下载ZIP/解压目录、Node与npm缓存保留；不会扫描磁盘删除你的项目。\n聊天、账号、模型配置及其他插件未删除；Codex可能保留其自有的禁用状态记录。\n当前桌面可能仍加载旧进程：完整退出，等旧主进程结束，重新启动一次后再做无插件快速重开对照。");
}
