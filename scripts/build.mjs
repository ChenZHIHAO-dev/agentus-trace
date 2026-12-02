import { build } from "esbuild";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
await mkdir(path.join(root, "dist"), { recursive: true });
const packageInfo = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const manifest = JSON.parse(await readFile(path.join(root, ".codex-plugin/plugin.json"), "utf8"));
if (packageInfo.version !== manifest.version) throw new Error("package.json与插件清单版本不一致。");
const logo = await readFile(path.join(root, "assets/logo.svg"), "utf8");
const ui = await build({
  absWorkingDir: root, entryPoints: ["src/ui/main.ts"], bundle: true, minify: true,
  platform: "browser", target: "es2022", format: "iife", write: false, metafile: true, loader: { ".svg": "text" },
});
const css = await readFile(path.join(root, "src/ui/styles.css"), "utf8");
const script = ui.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="' + ("data:image/svg+xml," + encodeURIComponent(logo)) + '"><title>Agentus Trace · Agent 执行轨迹</title><style>' +
  css.replace(/<\/style/gi, "<\\/style") + '</style></head><body><main id="app"></main><script>' + script + '</script></body></html>';
await writeFile(path.join(root, "dist/viewer.html"), html, "utf8");
const server = await build({
  absWorkingDir: root, entryPoints: ["src/cli.ts"], outfile: "dist/server.mjs", bundle: true,
  platform: "node", target: "node24", format: "esm", metafile: true,
  banner: { js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
});
// 安装验证同样打包依赖，下载发行包后无需npm安装依赖。
const verifier = await build({ absWorkingDir: root, entryPoints: ["scripts/verify-plugin.mjs"], outfile: "dist/verify-plugin.mjs", bundle: true, platform: "node", target: "node24", format: "esm", metafile: true,
  banner: { js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' } });
const updater = await build({ absWorkingDir: root, entryPoints: ["src/updates/cli.ts"], outfile: "dist/update.mjs", bundle: true, platform: "node", target: "node24", format: "esm", metafile: true });
await build({ absWorkingDir: root, entryPoints: ["scripts/uninstall.mjs"], outfile: "dist/uninstall.mjs", bundle: true, platform: "node", target: "node24", format: "esm", metafile: true });
await build({ absWorkingDir: root, entryPoints: ["scripts/manage.mjs"], outfile: "dist/manage.mjs", bundle: true, platform: "node", target: "node24", format: "esm" });
// 分发的单文件服务包含依赖实现，随产物保留实际打包依赖的完整许可。
const packages = new Map();
for (const input of [...Object.keys(ui.metafile.inputs), ...Object.keys(server.metafile.inputs), ...Object.keys(verifier.metafile.inputs), ...Object.keys(updater.metafile.inputs)]) {
  if (!input.includes("node_modules/")) continue;
  let directory = path.dirname(path.resolve(root, input));
  while (directory.startsWith(root) && directory !== root) {
    try {
      const meta = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
      if (meta.name && meta.version) { packages.set(meta.name + "@" + meta.version, { directory, meta }); break; }
    } catch {}
    directory = path.dirname(directory);
  }
}
let notices = "Bundled third-party licenses\n\nOriginal Agentus Trace material is PolyForm-Noncommercial-1.0.0.\nThe following third-party material retains its own license.\n";
for (const [name, { directory, meta }] of [...packages].sort(([a], [b]) => a.localeCompare(b))) {
  notices += "\n\n======== " + name + " (" + String(meta.license ?? "see text") + ") ========\n";
  let found = false;
  for (const name of ["LICENSE", "LICENSE.md", "LICENSE.txt", "license", "license.md", "COPYING", "NOTICE", "NOTICE.md", "NOTICE.txt"]) {
    try { notices += "\n" + await readFile(path.join(directory, name), "utf8") + "\n"; found = true; } catch {}
  }
  if (!found) throw new Error("找不到已打包依赖的许可文本：" + name);
}
await writeFile(path.join(root, "dist/THIRD_PARTY_LICENSES.txt"), notices);
console.log("构建完成：dist/server.mjs + dist/viewer.html + dist/verify-plugin.mjs + dist/update.mjs + dist/uninstall.mjs（含第三方许可）");
