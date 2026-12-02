import { readFile, access } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { uninstall } from "./uninstall-core.mjs";
import { compareVersions } from "../src/updates/releases.ts";
import { VERSION } from "../src/core/version.ts";
const home = path.resolve(process.env.CODEX_HOME || path.join(homedir(), ".codex"));
const own = path.join(home, "agentus-trace"), cache = path.join(home, "plugins/cache/agentus-local/agentus-trace");
async function installed() {
  try { return JSON.parse(await readFile(path.join(own,"marketplace/plugins/agentus-trace/.codex-plugin/plugin.json"),"utf8")).version; }
  catch(error) { if(error.code === "ENOENT") return undefined; throw error; }
}
try {
  let action = process.argv[2] || "menu";
  console.log(`Agentus Trace 管理器 v${VERSION}`);
  if(action === "menu") {
    console.log("\n  [1] 📦 安装 / 重新安装\n  [2] 🔄 更新已安装插件\n  [3] 🗑️ 卸载插件\n  [4] 📍 查看版本与安装位置\n  [0] 🚪 退出\n\n只输入一个数字，再按回车。源码和手动下载的ZIP不会自动删除。\n");
    const terminal = createInterface({input:process.stdin,output:process.stdout});
    try { const answer = (await terminal.question("请输入 [0–4]：")).trim(); action = ({1:"install",2:"update",3:"uninstall",4:"status",0:"exit"})[answer] || "invalid"; } finally { terminal.close(); }
  }
  const installBundle = () => {
    const installer = fileURLToPath(new URL("../scripts/install.mjs",import.meta.url));
    const result = spawnSync(process.execPath,[installer],{cwd:homedir(),stdio:"inherit",windowsHide:true,env:{...process.env,CODEX_HOME:home}});
    if(result.error || result.status !== 0) throw new Error(result.error?.message || "安装未完成，请查看上方阶段提示。");
  };
  if(action === "uninstall") await uninstall({home});
  else if(action === "status") console.log(`安装版本：${await installed() || "未安装"}\n固定安装目录：${own}\n宿主缓存目录：${cache}\n本管理器：${fileURLToPath(import.meta.url)}（当前管理入口；不代表插件运行目录）`);
  else if(action === "update") {
    // 本地旧管理器也查询远端，不能用自身版本误报“最新”。
    const current = await installed();
    if (!current || compareVersions(VERSION, current) > 0) {
      console.log(`📦 使用已下载并校验的 v${VERSION} 升级安装副本。`);
      installBundle();
    } else {
      const fixed = path.join(own,"update.mjs");
      const updater = await access(fixed).then(() => fixed, error => { if(error.code !== "ENOENT") throw error; return fileURLToPath(new URL("./update.mjs",import.meta.url)); });
      const result = spawnSync(process.execPath,[updater],{cwd:homedir(),stdio:"inherit",windowsHide:true,env:{...process.env,CODEX_HOME:home}});
      if(result.error || result.status !== 0) throw new Error(result.error?.message || "更新未完成，请查看上方提示。");
    }
  }
  else if(action === "install") { installBundle(); } else if(action !== "exit") throw new Error("请选择安装、更新、卸载或查看位置。");
} catch(error) { console.error("❌ [操作未完成] " + error.message); process.exitCode=1; }
