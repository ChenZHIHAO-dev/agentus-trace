import { PUBLIC_FILES } from "./distribution.mjs";
import { findCodex, findNpm } from "./install-support.mjs";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile, copyFile, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("../", import.meta.url));
let phase = "检查参数";
function step(number, text) { phase = text; console.log(`\n[${number}/5] ${text}`); }
function execute(command, args, { capture = false } = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8", windowsHide: true, ...(capture ? {} : { stdio: "inherit" }) });
  if (result.error) throw new Error(`无法启动 ${path.basename(command)}（${result.error.code}）：${result.error.message}`);
  if (result.status !== 0) throw new Error(`命令退出码 ${result.status ?? result.signal}。${capture ? "\n" + (result.stderr || result.stdout || "").trim() : "请查看上方命令输出。"}`);
  return result.stdout;
}
async function install() {
  const { values } = parseArgs({ options: { "prepare-only": { type: "boolean" }, codex: { type: "string" } } });
  const info = JSON.parse(await readFile(path.join(root, ".codex-plugin/plugin.json"), "utf8"));
  const prepareOnly = values["prepare-only"];
  console.log(`Agentus Trace v${info.version} · 插件安装器`);
  step(1, "🔎 检查运行环境");
  if (Number(process.versions.node.split(".")[0]) < 24) throw new Error(`需要Node.js 24+，当前为${process.version}。`);
  const cli = prepareOnly ? undefined : findCodex({ explicit: values.codex });
  if (cli) {
    execute(cli.command, [...cli.args, "plugin", "--help"], { capture: true });
    console.log(`✅ [环境就绪] Node ${process.version} · ${cli.version}`);
    console.log(`Codex入口：${cli.command}${cli.args.length ? " " + cli.args.join(" ") : ""}`);
  }
  step(2, "📦 准备运行文件");
  if (existsSync(path.join(root, "src/cli.ts"))) {
    const npm = findNpm();
    console.log("检测到源码：自动安装锁定依赖并构建，无需手动运行npm命令。");
    execute(npm.command, [...npm.args, "ci", "--ignore-scripts"]);
    execute(process.execPath, [path.join(root, "scripts/build.mjs")]);
  } else console.log("检测到预构建插件包，跳过依赖下载和构建。");
  for (const file of ["server.mjs", "viewer.html", "verify-plugin.mjs", "update.mjs", "uninstall.mjs", "manage.mjs", "THIRD_PARTY_LICENSES.txt"]) {
    if (!existsSync(path.join(root, "dist", file))) throw new Error("缺少运行文件dist/" + file + "，请下载完整插件ZIP或完整源码。");
  }
  step(3, "📁 准备固定安装源");
  const codexHome = path.resolve(process.env.CODEX_HOME || path.join(homedir(), ".codex"));
  // 安装源与下载目录分离；宿主缓存仍通过官方CLI管理，不直接写缓存。
  const marketplace = prepareOnly ? path.join(root, ".local/install-marketplace") : path.join(codexHome, "agentus-trace/marketplace");
  const plugin = path.join(marketplace, "plugins/agentus-trace");
  for (const file of [...PUBLIC_FILES, ".codex-plugin/plugin.json", "dist/server.mjs", "dist/viewer.html", "dist/verify-plugin.mjs", "dist/update.mjs", "dist/uninstall.mjs", "dist/manage.mjs", "dist/THIRD_PARTY_LICENSES.txt"]) {
    const target = path.join(plugin, file); await mkdir(path.dirname(target), { recursive: true });
    await copyFile(path.join(root, file), target);
  }
  const mcp = JSON.parse(await readFile(path.join(root, ".mcp.json"), "utf8"));
  mcp.mcpServers.agentus_trace.command = process.execPath;
  await writeFile(path.join(plugin, ".mcp.json"), JSON.stringify(mcp, null, 2) + "\n");
  const catalog = { name: "agentus-local", plugins: [{ name: "agentus-trace", source: { source: "local", path: "./plugins/agentus-trace" }, policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" }, category: "Productivity" }] };
  await mkdir(path.join(marketplace, ".agents/plugins"), { recursive: true });
  await writeFile(path.join(marketplace, ".agents/plugins/marketplace.json"), JSON.stringify(catalog, null, 2) + "\n");
  if (prepareOnly) { console.log("📦 [仅准备] " + marketplace + "\n尚未注册、安装或验证插件。"); return; }
  step(4, "🔌 注册并安装插件");
  const register = () => JSON.parse(execute(cli.command, [...cli.args, "plugin", "marketplace", "add", marketplace, "--json"], { capture: true }));
  let catalogResult;
  try { catalogResult = register(); } catch (error) {
    // 旧CLI不能直接更新同名市场来源；只迁移本安装器的单插件市场，不卸载运行缓存。
    if (!/already added from a different source/i.test(error.message)) throw error;
    const list = JSON.parse(execute(cli.command, [...cli.args, "plugin", "marketplace", "list", "--json"], { capture: true }));
    const old = list.marketplaces?.find(value => value.name === "agentus-local");
    const catalog = old?.root ? JSON.parse(await readFile(path.join(old.root, ".agents/plugins/marketplace.json"), "utf8")) : undefined;
    if (catalog?.name !== "agentus-local" || catalog.plugins?.length !== 1 || catalog.plugins[0].name !== "agentus-trace") throw new Error("同名市场并非本插件的标准安装源，未自动移除；请在Codex插件设置检查agentus-local。");
    console.log("🔄 迁移本插件的旧市场登记，保留已安装运行缓存。");
    execute(cli.command, [...cli.args, "plugin", "marketplace", "remove", "agentus-local", "--json"], { capture: true });
    catalogResult = register();
  }
  if (typeof catalogResult.installedRoot !== "string" || await realpath(catalogResult.installedRoot) !== await realpath(marketplace)) throw new Error("市场注册未指向固定安装源，请保留下载目录并检查CLI返回结果。");
  const installed = JSON.parse(execute(cli.command, [...cli.args, "plugin", "add", "agentus-trace@agentus-local", "--json"], { capture: true }));
  if (!installed.installedPath || installed.version !== info.version || installed.pluginId !== "agentus-trace@agentus-local") throw new Error("CLI返回的安装身份/版本不一致，未报告安装成功。");
  console.log("✅ [注册完成] " + installed.name + " v" + installed.version);
  step(5, "🧪 验证实际安装副本");
  execute(process.execPath, [path.join(root, "dist/verify-plugin.mjs")]);
  // 验证通过后才更新固定入口；以后删除源码/下载目录仍能运行更新器。
  const updateScript = path.join(codexHome, "agentus-trace/update.mjs");
  await copyFile(path.join(root, "dist/update.mjs"), updateScript);
  await copyFile(path.join(root, "dist/uninstall.mjs"), path.join(codexHome, "agentus-trace/uninstall.mjs"));
  console.log(`\n✅ [安装并验证成功] Agentus Trace v${info.version}`);
  console.log("📍 安装根目录：" + path.join(codexHome, "agentus-trace"));
  console.log("📍 固定安装源：" + catalogResult.installedRoot);
  console.log("📍 插件运行副本：" + installed.installedPath);
  const quotedUpdate = process.platform === "win32" ? "'" + updateScript.replaceAll("'", "''") + "'" : "'" + updateScript.replaceAll("'", "'\\''") + "'";
  console.log("🔄 以后更新：node " + quotedUpdate);
  console.log("🗑️ 卸载插件：node " + quotedUpdate.replace("update.mjs", "uninstall.mjs"));
  console.log("📦 本次安装输入：" + root);
  console.log("🧹 下载目录与开发源码不会被安装/更新/卸载程序自动删除；确认不再开发后可自行删除。Node、固定安装源和运行缓存请保留。");
  if (process.platform === "win32") console.log("🛠️ 统一管理（安装/更新/卸载/位置）：irm https://raw.githubusercontent.com/ChenZHIHAO-dev/agentus-trace/main/scripts/setup.ps1 | iex");
  console.log("👉 待任务结束后完整退出桌面，等旧桌面主进程退出后再打开（不要立即重开），再进入：目标聊天 → 右侧新建标签页（＋）→“打开”旁⋯ →“Agent 执行轨迹”。");
  console.log("这是独立协议验证；实际桌面入口尚需打开确认。安装器不会重启桌面或停止任务。");
}
try { await install(); } catch (error) {
  console.error(`\n❌ [安装未完成] ${phase}\n${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
