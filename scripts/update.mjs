/** 源码入口：更新已安装插件到最新发布；不git pull、不覆盖开发改动。 */
import {existsSync} from "node:fs";
import {homedir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {findNpm} from "./install-support.mjs";
const root=fileURLToPath(new URL("../",import.meta.url));
const home=path.resolve(process.env.CODEX_HOME || path.join(homedir(),".codex"));
try {
  let updater=path.join(home,"agentus-trace/update.mjs");
  const run=(command,args)=>{const r=spawnSync(command,args,{cwd:root,stdio:"inherit",windowsHide:true});if(r.error || r.status!==0)throw new Error(r.error?.message || "操作未完成，请查看上方提示。");};
  if(!existsSync(updater)) {
    updater=path.join(root,"dist/update.mjs");
    if(!existsSync(updater)) {
      console.log("📦 首次准备源码更新器：安装锁定依赖并构建。此操作不修改你的Git源码。");
      const npm=findNpm();run(npm.command,[...npm.args,"ci","--ignore-scripts"]);run(process.execPath,[path.join(root,"scripts/build.mjs")]);
    }
  }
  run(process.execPath,[updater,...process.argv.slice(2)]);
} catch(error){console.error("❌ [更新未完成] "+error.message);process.exitCode=1;}
