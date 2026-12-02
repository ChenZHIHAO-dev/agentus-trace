import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, copyFile, readFile, writeFile, rename, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { findCodex, findNpm } from "../scripts/install-support.mjs";
import { PUBLIC_FILES } from "../scripts/distribution.mjs";

const exec = promisify(execFile);
const ok = { status: 0, stdout: "codex-cli synthetic-version\n" };
test("Windows PATH使用exe；npm的cmd入口转换成Node argv，不经过shell", () => {
  const p = path.win32, base = "C:\\Tools with spaces & chars", exe = p.join(base, "codex.exe");
  const calls = []; const run = (file, args) => { calls.push([file, args]); return ok; };
  assert.equal(findCodex({ platform: "win32", env: { Path: base }, exists: file => file === exe, run }).command, exe);
  const shim = p.join(base, "codex.cmd"), js = p.join(base, "node_modules/@openai/codex/bin/codex.js");
  const resolved = findCodex({ platform: "win32", node: "C:\\Node\\node.exe", env: { PATH: base }, exists: file => [shim, js].includes(file), run });
  assert.deepEqual(resolved.args, [js]); assert.equal(calls.at(-1)[1][1], "--version");
  assert.ok(calls.every(([file]) => !/\.(cmd|ps1)$/i.test(file)));
});
test("PATH缺少Codex时按Store实际登记发现入口，不硬编码包版本或用户目录", () => {
  const folder = "C:\\Program Files\\WindowsApps\\OpenAI.Codex_synthetic", binary = path.win32.join(folder, "app/resources/codex.exe");
  const calls = [];
  const found = findCodex({ platform: "win32", env: { PATH: "", SystemRoot: "C:\\Windows" }, exists: file => file === binary,
    run: (file, args) => { calls.push([file, args]); return file.endsWith("powershell.exe") ? { status: 0, stdout: JSON.stringify([folder]) } : ok; } });
  assert.equal(found.command, binary);
  assert.ok(calls[0][1].at(-1).includes("Get-AppxPackage -Name OpenAI.Codex"));
  assert.ok(!calls[0][1].includes("-ExecutionPolicy"));
});
test("Unix PATH保留原生执行入口；缺失Codex明确报告，指定路径不悄悄回退", () => {
  const found = findCodex({ platform: "darwin", env: { PATH: "/usr/local/bin" }, exists: file => file === "/usr/local/bin/codex", run: () => ok });
  assert.equal(found.command, "/usr/local/bin/codex");
  assert.throws(() => findCodex({ platform: "darwin", env: {}, exists: () => false }), /未找到可运行/);
  assert.throws(() => findCodex({ platform: "win32", explicit: "C:\\missing.exe", exists: () => false }), /指定的Codex入口/);
});
test("源码npm解析使用Node脚本入口，覆盖Windows和macOS常见布局", () => {
  for (const [platform, node, expected] of [["win32", "C:\\Node\\node.exe", "C:\\Node\\node_modules\\npm\\bin\\npm-cli.js"], ["darwin", "/opt/node/bin/node", "/opt/node/lib/node_modules/npm/bin/npm-cli.js"]]) {
    const result = findNpm({ platform, node, env: {}, exists: file => file === expected });
    assert.deepEqual(result, { command: node, args: [expected] });
  }
  assert.throws(() => findNpm({ env: { npm_execpath: "npm.ps1" }, exists: () => false }), /源码构建需要npm/);
});
async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), "agentus-install-test-"));
  t.after(async () => {
    const relative = path.relative(path.resolve(tmpdir()), path.resolve(directory));
    assert.ok(relative && !relative.startsWith("..") && !path.isAbsolute(relative));
    await rm(directory, { recursive: true, force: true });
  });
  const download = path.join(directory, "download space & chars"), home = path.join(directory, "codex-home");
  for (const file of [...PUBLIC_FILES, ".codex-plugin/plugin.json", ".mcp.json", "scripts/install.mjs", "scripts/install-support.mjs", "scripts/distribution.mjs", "dist/server.mjs", "dist/viewer.html", "dist/verify-plugin.mjs", "dist/update.mjs", "dist/uninstall.mjs", "dist/manage.mjs", "dist/THIRD_PARTY_LICENSES.txt"]) {
    const target = path.join(download, file); await mkdir(path.dirname(target), { recursive: true }); await copyFile(file, target);
  }
  const info = JSON.parse(await readFile(".codex-plugin/plugin.json", "utf8"));
  const env = { ...process.env, CODEX_HOME: home, NODE_PATH: "" };
  return { directory, download, home, env, version: info.version, installed: path.join(home, "plugins/cache/agentus-local/agentus-trace", info.version) };
}
const fakeCli = `import { readFile,writeFile,mkdir,cp,access,unlink } from "node:fs/promises";
import path from "node:path";
const args=process.argv.slice(2), home=process.env.CODEX_HOME;
const record=path.join(home,"marketplace-test.json");
const print=value=>console.log(JSON.stringify(value));
if(args[0]==="--version") console.log("codex-cli synthetic");
else if(args[1]==="--help") console.log("plugin marketplace add list remove");
else if(args[1]==="marketplace") {
 if(args[2]==="list") {const value=JSON.parse(await readFile(record,"utf8"));print({marketplaces:[{name:"agentus-local",root:value.source}]});}
 else if(args[2]==="remove") {await unlink(record);print({marketplaceName:"agentus-local"});}
 else {let old;try{old=JSON.parse(await readFile(record,"utf8"));}catch{} if(old&&old.source!==args[3]){console.error("Error: marketplace 'agentus-local' is already added from a different source; remove it before adding this source");process.exitCode=1;}else{await mkdir(home,{recursive:true}); await writeFile(record,JSON.stringify({source:args[3]})); print({installedRoot:args[3],marketplaceName:"agentus-local"});}}
}
else if(args[1]==="add") {const {source}=JSON.parse(await readFile(record,"utf8"));const plugin=path.join(source,"plugins/agentus-trace"); const info=JSON.parse(await readFile(path.join(plugin,".codex-plugin/plugin.json"),"utf8"));const target=path.join(home,"plugins/cache/agentus-local/agentus-trace",info.version);await mkdir(path.dirname(target),{recursive:true});await cp(plugin,target,{recursive:true});print({installedPath:target,pluginId:"agentus-trace@agentus-local",name:"agentus-trace",version:info.version});}
else if(args[1]==="list") {const {source}=JSON.parse(await readFile(record,"utf8"));await access(path.join(source,".agents/plugins/marketplace.json"));print({marketplaceAvailable:true});}
else process.exitCode=2;`;
test("预构建单命令完成安装和真实MCP验证，移走下载目录后市场与缓存都可用", { timeout: 30_000 }, async t => {
  const f = await fixture(t), cli = path.join(f.directory, "synthetic-cli.mjs"); await writeFile(cli, fakeCli);
  const result = await exec(process.execPath, [path.join(f.download, "scripts/install.mjs"), "--codex", cli], { cwd: f.directory, env: f.env, windowsHide: true });
  assert.match(result.stdout, /跳过依赖下载和构建/); assert.match(result.stdout, /✅ \[安装并验证成功\]/);
  assert.ok(result.stdout.indexOf("[验证通过]") < result.stdout.indexOf("[安装并验证成功]"));
  const config = JSON.parse(await readFile(path.join(f.home, "marketplace-test.json"), "utf8"));
  assert.equal(config.source, path.join(f.home, "agentus-trace/marketplace"));
  const moved = path.join(f.directory, "moved-download"); assert.equal(path.dirname(moved), f.directory); await rename(f.download, moved);
  const check = await exec(process.execPath, [path.join(f.installed, "dist/verify-plugin.mjs")], { cwd: f.directory, env: f.env, windowsHide: true });
  assert.match(check.stdout, /验证通过/);
  await access(path.join(f.home, "agentus-trace/update.mjs"));
  const list = await exec(process.execPath, [cli, "plugin", "list"], { cwd: f.directory, env: f.env, windowsHide: true });
  assert.equal(JSON.parse(list.stdout).marketplaceAvailable, true);
});
test("安装前缺少CLI会停在环境阶段；独立验证缺文件给出原因而非未捕获堆栈", { timeout: 20_000 }, async t => {
  const f = await fixture(t);
  await assert.rejects(exec(process.execPath, [path.join(f.download, "scripts/install.mjs"), "--codex", path.join(f.directory, "missing.exe")], { env: f.env, windowsHide: true }), error => {
    assert.match(error.stderr, /❌ \[安装未完成\].*检查运行环境/); assert.doesNotMatch(error.stderr, /at file:|node:internal/); assert.doesNotMatch(error.stdout, /安装并验证成功/); return true;
  });
  await assert.rejects(exec(process.execPath, [path.join(f.download, "dist/verify-plugin.mjs")], { env: f.env, windowsHide: true }), error => { assert.match(error.stderr, /未找到完整的安装副本/); assert.doesNotMatch(error.stderr, /node:internal/); return true; });
});
test("prepare-only只写本地准备目录，不显示安装成功或注册市场", { timeout: 20_000 }, async t => {
  const f = await fixture(t);
  const result = await exec(process.execPath, [path.join(f.download, "scripts/install.mjs"), "--prepare-only"], { env: f.env, windowsHide: true });
  assert.match(result.stdout, /仅准备/); assert.doesNotMatch(result.stdout, /安装并验证成功/);
  await access(path.join(f.download, ".local/install-marketplace/.agents/plugins/marketplace.json"));
  await assert.rejects(access(path.join(f.home, "agentus-trace/marketplace")));
});

for (const foreign of [false, true]) test(foreign ? "同名市场含其他插件时不自动移除" : "旧CLI的单插件市场自动迁移，旧运行缓存保留", { timeout: 30_000 }, async t => {
  const f = await fixture(t), cli = path.join(f.directory, "synthetic-cli.mjs"), old = path.join(f.directory, "old-marketplace");
  await writeFile(cli, fakeCli); await mkdir(path.join(old, ".agents/plugins"), { recursive: true });
  await writeFile(path.join(old, ".agents/plugins/marketplace.json"), JSON.stringify({ name: "agentus-local", plugins: [{ name: "agentus-trace" }, ...(foreign ? [{ name: "other-plugin" }] : [])] }));
  await mkdir(f.home, { recursive: true });
  const record = path.join(f.home, "marketplace-test.json"); await writeFile(record, JSON.stringify({ source: old }));
  const sentinel = path.join(f.home, "plugins/cache/agentus-local/agentus-trace/previous/sentinel.txt"); await mkdir(path.dirname(sentinel), { recursive: true }); await writeFile(sentinel, "existing runtime");
  const invoke = () => exec(process.execPath, [path.join(f.download, "scripts/install.mjs"), "--codex", cli], { env: f.env, windowsHide: true });
  if (foreign) {
    await assert.rejects(invoke(), error => { assert.match(error.stderr, /未自动移除/); return true; });
    assert.equal(JSON.parse(await readFile(record, "utf8")).source, old);
  } else {
    const result = await invoke(); assert.match(result.stdout, /迁移本插件/); assert.match(result.stdout, /安装并验证成功/);
    assert.equal(JSON.parse(await readFile(record, "utf8")).source, path.join(f.home, "agentus-trace/marketplace"));
  }
  assert.equal(await readFile(sentinel, "utf8"), "existing runtime");
});
