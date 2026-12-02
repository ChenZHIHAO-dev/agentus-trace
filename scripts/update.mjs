/** 源码入口：更新已安装插件到最新发布；不git pull、不覆盖开发改动。 */
import {existsSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {findNpm} from "./install-support.mjs";
const root=fileURLToPath(new URL("../",import.meta.url));
try {
  const updater=path.join(root,"dist/update.mjs");
  const run=(command,args)=>{const r=spawnSync(command,args,{cwd:root,stdio:"inherit",windowsHide:true});if(r.error || r.status!==0)throw new Error(r.error?.message || "操作未完成，请查看上方提示。");};
  // 使用当前源码构建的更新器，避免把请求再次交给旧版固定更新程序。
  if(!existsSync(path.join(root,"node_modules/esbuild/package.json"))) {
    console.log("📦 首次准备源码更新器：安装锁定依赖。开发源码保持原样。");
    const npm=findNpm();run(npm.command,[...npm.args,"ci","--ignore-scripts"]);
  }
  run(process.execPath,[path.join(root,"scripts/build.mjs")]);
  run(process.execPath,[updater,"--source",...process.argv.slice(2)]);
} catch(error){console.error("❌ [更新未完成] "+error.message);process.exitCode=1;}
