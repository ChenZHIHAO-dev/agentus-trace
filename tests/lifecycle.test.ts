import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { setImmediate as tick } from "node:timers/promises";
import { App } from "@modelcontextprotocol/ext-apps";
import { AppBridge } from "@modelcontextprotocol/ext-apps/app-bridge";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { NativeTraceClient } from "../src/ui/transport.js";

function deferred() { let resolve!: () => void; const promise = new Promise<void>(done => { resolve = done; }); return { promise, resolve }; }
function host(connect = Promise.resolve()) {
  let closed = 0;
  const calls: Array<{ name: string; signal?: AbortSignal }> = [];
  const result = { structuredContent: { mode: "native", session: { id: "synthetic-lifecycle" } }, _meta: { binding: { token: "synthetic-capability" } } };
  const app = { ontoolresult: undefined as ((result: unknown) => void) | undefined, onteardown: undefined as (() => Promise<unknown>) | undefined,
    addEventListener() {}, connect: () => connect, getHostContext: () => undefined,
    async callServerTool(request: { name: string }, options?: { signal?: AbortSignal }) { calls.push({ name: request.name, signal: options?.signal }); return result; } };
  const bridge = { close: async () => { closed++; } };
  const client = new NativeTraceClient(app as unknown as App, bridge as unknown as Transport);
  return { app, client, calls, result, closed: () => closed };
}
test("握手未结束即关闭，握手迟到后不再发trace_open", async () => {
  const gate = deferred(), f = host(gate.promise);
  f.client.dispose(); gate.resolve(); await tick();
  await assert.rejects(f.client.bootstrap(), /面板已关闭/);
  assert.deepEqual(f.calls, []); assert.equal(f.closed(), 1);
});
test("600ms初始等待期间关闭，清定时器并阻止延迟绑定", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = host(); await tick();
  const result = assert.rejects(f.client.bootstrap(), /面板已关闭/);
  f.client.dispose(); await result; t.mock.timers.tick(1000); await tick();
  assert.deepEqual(f.calls, []); f.client.dispose(); assert.equal(f.closed(), 1);
});
test("面板关闭取消在途读取，关闭后不再接受新的工具请求", async () => {
  const f = host(); f.app.ontoolresult?.(f.result); await f.client.bootstrap();
  let signal: AbortSignal | undefined;
  f.app.callServerTool = async (request, options) => { f.calls.push({ name: request.name, signal: options?.signal }); signal = options?.signal; return new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(new Error("synthetic request aborted")), { once: true })); };
  const pending = assert.rejects(f.client.readTimeline("synthetic-lifecycle"), /aborted/); await tick(); f.client.dispose(); await pending;
  assert.equal(signal?.aborted, true);
  await assert.rejects(f.client.readDetail("synthetic-lifecycle", "synthetic-event"), /面板已关闭/);
  assert.deepEqual(f.calls.map(call => call.name), ["trace_timeline"]);
});
test("host teardown先释放读数并返回确认，pagehide之后再关闭消息桥", async () => {
  const f = host(); f.client.setTeardown(() => f.client.dispose());
  await tick(); assert.deepEqual(await f.app.onteardown?.(), {});
  assert.equal(f.closed(), 0); assert.deepEqual(f.calls, []);
  f.client.dispose(); assert.equal(f.closed(), 1);
});
for (const scenario of ["eof-before-init", "closed-response-pipe"]) test(`stdio生命周期：${scenario}无需宿主强杀即可退出`, { timeout: 10_000 }, async () => {
  const child = spawn(process.execPath, ["dist/server.mjs", "--demo"], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  let stderr = ""; child.stderr.on("data", chunk => { stderr += chunk; });
  const outcome = new Promise<{ code: number | null; signal: string | null }>((resolve, reject) => { child.once("error", reject); child.once("exit", (code, signal) => resolve({ code, signal })); });
  if (scenario === "closed-response-pipe") {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "ui://agentus-trace/viewer.html" } }) + "\n");
    child.stdout.destroy();
  } else child.stdout.resume();
  child.stdin.end();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([outcome, new Promise<never>((_resolve, reject) => { timer = setTimeout(() => { child.kill(); reject(new Error("Synthetic MCP child did not exit after host pipe closure")); }, 5000); })]);
    assert.equal(result.code, 0); assert.equal(result.signal, null); assert.doesNotMatch(stderr, /Unhandled|node:events|EPIPE/);
  } finally { clearTimeout(timer); if (child.exitCode === null && child.signalCode === null) child.kill(); }
});

test("真实MCP Apps SDK在teardown确认送达前保持消息通道", { timeout: 10_000 }, async () => {
  const hostBridge = new AppBridge(null, { name: "synthetic-lifecycle-host", version: "1" }, { serverTools: {} }, { hostContext: {} });
  hostBridge.oncalltool = async () => ({ content: [], structuredContent: { mode: "native", session: { id: "synthetic-lifecycle" } }, _meta: { binding: { token: "synthetic-token" } } });
  const [hostTransport, appTransport] = InMemoryTransport.createLinkedPair();
  await hostBridge.connect(hostTransport);
  const app = new App({ name: "synthetic-lifecycle-app", version: "1" }, {}, { autoResize: false });
  const client = new NativeTraceClient(app, appTransport); client.setTeardown(() => client.dispose());
  try {
    await client.bootstrap();
    const acknowledged = await hostBridge.teardownResource({}, { timeout: 1500 });
    assert.deepEqual(acknowledged, {});
    await assert.rejects(client.readTimeline("synthetic-lifecycle"), /面板已关闭/);
  } finally { client.dispose(); await hostTransport.close(); }
});


test("真实stdio服务在大日志读取中收到EOF后及时自然退出", { timeout: 10_000 }, async t => {
  const directory = await mkdtemp(path.join(tmpdir(), "agentus-eof-test-"));
  const id = "synthetic-active-shutdown";
  await mkdir(path.join(directory, "sessions"));
  const row = JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "synthetic ".repeat(100), turn_id: "turn" } }) + "\n";
  await writeFile(path.join(directory, "sessions", id + ".jsonl"), JSON.stringify({ type: "session_meta", payload: { id } }) + "\n" + row.repeat(8000));
  const child = spawn(process.execPath, ["dist/server.mjs", "--home", directory], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  let buffer = "", stderr = "", eofAt = 0, finishedRead = false;
  child.stderr.on("data", chunk => { stderr += chunk; });
  const send = (value: unknown) => child.stdin.write(JSON.stringify(value) + "\n");
  const exited = new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("exit", resolve); });
  child.stdout.on("data", chunk => {
    buffer += String(chunk);
    for (;;) {
      const end = buffer.indexOf("\n"); if (end < 0) break;
      const response = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
      if (response.id === 1) {
        send({ jsonrpc: "2.0", method: "notifications/initialized" });
        send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "trace_open", arguments: {}, _meta: { threadId: id } } });
      }
      if (response.id === 2) {
        const token = response.result._meta.binding.token;
        send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "trace_timeline", arguments: { token, limit: 1 } } });
        setTimeout(() => { eofAt = performance.now(); child.stdin.end(); }, 25);
      }
      if (response.id === 3 && !eofAt) finishedRead = true;
    }
  });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "synthetic-eof-host", version: "1" } } });
    const code = await Promise.race([exited, new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error("MCP未在EOF后自然退出")), 5000); })]);
    assert.equal(code, 0); assert.ok(eofAt); assert.equal(finishedRead, false);
    assert.doesNotMatch(stderr, /Unhandled|node:events|EPIPE/);
    t.diagnostic(`合成大日志读取：EOF至自然退出 ${Math.round(performance.now() - eofAt)}ms`);
  } finally {
    clearTimeout(timeout);
    if (child.exitCode === null && child.signalCode === null) { child.kill(); await exited; }
    assert.equal(path.dirname(directory), path.resolve(tmpdir())); assert.ok(path.basename(directory).startsWith("agentus-eof-test-"));
    await rm(directory, { recursive: true, force: true });
  }
});


test("维护写工具仍验证面板绑定，不允许未绑定安装", async () => {
  const { createTraceServer } = await import("../src/host/codex/mcp-server.js");
  const { DemoReader } = await import("../src/demo.js");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const server = createTraceServer(new DemoReader(), "<html></html>");
  const client = new Client({ name: "synthetic-update-host", version: "1" });
  const [left, right] = InMemoryTransport.createLinkedPair(); await server.connect(right); await client.connect(left);
  try {
    const tools = await client.listTools(); const install = tools.tools.find(tool => tool.name === "trace_install_update");
    assert.equal(install?.annotations?.readOnlyHint, false); assert.deepEqual(install?._meta?.ui, { visibility: ["app"] });
    const result = await client.callTool({ name: "trace_install_update", arguments: { token: "foreign", value: "99.0.0" } });
    assert.equal(result.isError, true);
  } finally { await client.close(); await server.close(); }
});
