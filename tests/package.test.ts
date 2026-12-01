import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, copyFile, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { VIEW_URI } from "../src/host/codex/mcp-server.js";

test("安装产物在项目之外、没有node_modules时可独立提供MCP与界面", { timeout: 20_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "agentus-package-test-"));
  await mkdir(join(directory, "dist"));
  const names = ["server.mjs", "viewer.html", "THIRD_PARTY_LICENSES.txt"];
  for (const name of names) await copyFile(join("dist", name), join(directory, "dist", name));
  const client = new Client({ name: "clean-package-host", version: "1" });
  // 与桌面legacy loader一致：cwd相对安装根解析；args不做占位符替换。
  const descriptor = JSON.parse(await readFile(".mcp.json", "utf8"));
  const launch = descriptor.mcpServers.agentus_trace;
  assert.equal(launch.cwd, ".");
  assert.ok(launch.args.every((argument: string) => !argument.includes("${")));
  const transport = new StdioClientTransport({
    command: process.execPath, args: [...launch.args, "--demo"], cwd: resolve(directory, launch.cwd),
    env: { ...Object.fromEntries(Object.entries(process.env).filter((pair): pair is [string, string] => typeof pair[1] === "string")), NODE_PATH: "" },
    stderr: "pipe",
  });
  try {
    await client.connect(transport);
    const opened = await client.callTool({ name: "trace_open", arguments: {}, _meta: { threadId: "demo-main" } });
    assert.notEqual(opened.isError, true);
    const resource = await client.readResource({ uri: VIEW_URI });
    assert.match((resource.contents[0] as { text: string }).text, /Agentus Trace/);
    assert.match(await readFile(join(directory, "dist", "THIRD_PARTY_LICENSES.txt"), "utf8"), /Permission is hereby granted/);
  } finally {
    await client.close();
    // 该路径由本测试mkdtemp创建，固定在系统临时目录的独占前缀内。
    if (!directory.startsWith(join(tmpdir(), "agentus-package-test-"))) throw new Error("Unexpected temporary path");
    await rm(directory, { recursive: true, force: true });
  }
});

test("发行包验证器在没有源码或SDK目录的独立目录中可运行", { timeout: 20_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "agentus-release-test-"));
  const info = JSON.parse(await readFile(".codex-plugin/plugin.json", "utf8"));
  const home = join(directory, "home");
  const installed = join(home, "plugins/cache/agentus-local/agentus-trace", info.version);
  await mkdir(join(directory, "dist"), { recursive: true }); await mkdir(join(directory, ".codex-plugin"));
  await writeFile(join(directory, ".codex-plugin/plugin.json"), JSON.stringify(info));
  await copyFile("dist/verify-plugin.mjs", join(directory, "dist/verify-plugin.mjs"));
  await mkdir(join(installed, "dist"), { recursive: true });
  for (const name of ["server.mjs", "viewer.html", "THIRD_PARTY_LICENSES.txt"]) await copyFile(join("dist", name), join(installed, "dist", name));
  await writeFile(join(installed, ".mcp.json"), JSON.stringify({ mcpServers: { agentus_trace: { command: process.execPath, args: ["./dist/server.mjs"], cwd: "." } } }));
  try {
    const result = await promisify(execFile)(process.execPath, [join(directory, "dist/verify-plugin.mjs"), "--home", home], { cwd: directory, env: { ...process.env, NODE_PATH: "" }, windowsHide: true });
    assert.match(result.stdout, /实际配置启动成功/);
  } finally {
    if (!directory.startsWith(join(tmpdir(), "agentus-release-test-"))) throw new Error("Unexpected temporary path");
    await rm(directory, { recursive: true, force: true });
  }
});
