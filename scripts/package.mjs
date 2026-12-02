import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { PUBLIC_FILES } from "./distribution.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const info = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const folder = path.join(root, ".scratch", "releases"); await mkdir(folder, { recursive: true });
const name = `agentus-trace-${info.version}`;
const files = [...PUBLIC_FILES, "package.json", ".mcp.json", ".codex-plugin/plugin.json", "scripts/install.mjs", "scripts/install-support.mjs", "scripts/distribution.mjs", "dist/server.mjs", "dist/viewer.html", "dist/verify-plugin.mjs", "dist/update.mjs", "dist/uninstall.mjs", "dist/manage.mjs", "dist/THIRD_PARTY_LICENSES.txt"];
for (const file of files) await readFile(path.join(root, file));
// Python标准库只用于开发期生成ZIP；插件运行和安装仍仅依赖Node与Codex CLI。
const code = `import json,sys,zipfile
from pathlib import Path
p=json.load(sys.stdin)
root=Path(p["root"]).resolve()
with zipfile.ZipFile(p["output"],"w",compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for name in p["files"]:
  target=(root/name).resolve()
  assert target.is_relative_to(root) and target.is_file()
  z.write(target,p["prefix"]+"/"+name)
`;
let result;
for (const command of ["python", "python3"]) {
  result = spawnSync(command, ["-c", code], { input: JSON.stringify({ root, files, prefix: name, output: path.join(folder, name + ".zip") }), encoding: "utf8", windowsHide: true });
  if (!result.error) break;
}
if (result.error || result.status !== 0) throw new Error(result.stderr || "生成发行包需要开发环境中的Python标准库。");
const hash = createHash("sha256").update(await readFile(path.join(folder, name + ".zip"))).digest("hex");
await writeFile(path.join(folder, name + ".sha256"), hash + "  " + name + ".zip\n");
console.log(path.join(folder, name + ".zip"));
console.log("发行包仅含白名单构建产物、说明和安装器，不含源码、个人Node路径或真实数据。");
