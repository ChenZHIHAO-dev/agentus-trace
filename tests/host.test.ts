import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createTraceServer, VIEW_URI } from "../src/host/codex/mcp-server.js";
import { startPreviewServer } from "../src/host/codex/preview-server.js";
import { DemoReader } from "../src/demo.js";

test("MCP入口按宿主threadId绑定；共享连接不允许跨聊天读令牌", async () => {
  const reader = new DemoReader();
  const server = createTraceServer(reader, "<!doctype html><html><body>synthetic</body></html>");
  const client = new Client({ name: "synthetic-host", version: "1" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide); await client.connect(clientSide);
  try {
    const tools = await client.listTools();
    const entry = tools.tools.find(tool => tool.name === "trace_open");
    assert.deepEqual(entry?._meta?.["openai/ui"], { entrypoints: [{ type: "thread" }] });
    const resource = await client.readResource({ uri: VIEW_URI });
    assert.equal(resource.contents[0].mimeType, "text/html;profile=mcp-app");
    assert.deepEqual(resource.contents[0]._meta?.["openai/ui"], { preferredDisplayMode: "fullscreen", availableDisplayModes: ["fullscreen"] });
    const missing = await client.callTool({ name: "trace_open", arguments: {} });
    assert.equal(missing.isError, true);
    const opened = await client.callTool({ name: "trace_open", arguments: {}, _meta: { threadId: "demo-main" } });
    assert.notEqual(opened.isError, true);
    const binding = opened._meta?.binding as { token: string; threadId: string };
    assert.equal(binding.threadId, "demo-main");
    assert.equal(typeof (opened.structuredContent as { version?: string }).version, "string");
    const updateTool = tools.tools.find(tool => tool.name === "trace_check_update");
    assert.equal(updateTool?.annotations?.readOnlyHint, true); assert.deepEqual(updateTool?._meta?.ui, { visibility: ["app"] });
    const unauthorizedUpdate = await client.callTool({ name: "trace_check_update", arguments: { token: "foreign-token" } });
    assert.equal(unauthorizedUpdate.isError, true);
    const timeline = await client.callTool({ name: "trace_timeline", arguments: { token: binding.token, limit: 2 }, _meta: { threadId: "demo-main" } });
    assert.equal((timeline.structuredContent as unknown as { events: unknown[] }).events.length, 2);
    const foreignHost = await client.callTool({ name: "trace_timeline", arguments: { token: binding.token }, _meta: { threadId: "another-chat" } });
    assert.equal(foreignHost.isError, true);
    const foreignInput = await client.callTool({ name: "trace_timeline", arguments: { token: binding.token, sessionId: "another-chat" }, _meta: { threadId: "demo-main" } });
    assert.equal(foreignInput.isError, true);
    const child = await client.callTool({ name: "trace_timeline", arguments: { token: binding.token, sessionId: "demo-worker" }, _meta: { threadId: "demo-main" } });
    assert.notEqual(child.isError, true);
    const capabilityOnly = await client.callTool({ name: "trace_timeline", arguments: { token: binding.token } });
    assert.notEqual(capabilityOnly.isError, true);
  } finally { await client.close(); await server.close(); }
});

test("本地预览需要能力令牌、拒绝跨站和非法分页", async () => {
  const preview = await startPreviewServer(new DemoReader(), "<html><head></head><body>合成演示</body></html>", { port: 0, demo: true });
  const url = new URL(preview.url); const headers = { "X-Agentus-Token": url.hash.slice(1) };
  try {
    const page = await fetch(url.origin);
    assert.match(await page.text(), /__AGENTUS_PREVIEW__/);
    assert.equal((await fetch(url.origin + "/api/sessions")).status, 403);
    assert.equal((await fetch(url.origin + "/api/sessions", { headers: { ...headers, Origin: "https://foreign.invalid" } })).status, 403);
    const list = await fetch(url.origin + "/api/sessions", { headers });
    assert.equal(list.status, 200);
    assert.equal((await list.json())[0].id, "demo-main");
    assert.equal((await fetch(url.origin + "/api/timeline?sessionId=demo-main&limit=-2", { headers })).status, 400);
    assert.equal((await fetch(url.origin + "/api/sessions", { headers: { "X-Agentus-Token": "é".repeat(48) } })).status, 403);
    const detail = await fetch(url.origin + "/api/detail?sessionId=demo-main&eventId=demo-8", { headers });
    assert.match((await detail.json()).input, /Update File/);
  } finally { await new Promise<void>(resolve => preview.server.close(() => resolve())); }
});

test("构建产物可作为真实stdio MCP服务启动", { timeout: 20_000 }, async () => {
  const client = new Client({ name: "stdio-smoke-host", version: "1" });
  const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/server.mjs", "--demo"], stderr: "pipe" });
  await client.connect(transport);
  try {
    const result = await client.callTool({ name: "trace_open", arguments: {}, _meta: { threadId: "demo-main" } });
    assert.equal((result.structuredContent as { mode: string }).mode, "native");
    const resource = await client.readResource({ uri: VIEW_URI });
    assert.match((resource.contents[0] as { text: string }).text, /Agentus Trace/);
  } finally { await client.close(); }
});


test("原生入口先返回绑定与UI，日志暂不可用时仍能打开并在面板显示错误", async () => {
  let reads = 0;
  const server = createTraceServer({
    async readTimeline() { reads++; throw new Error("Synthetic source unavailable"); },
    async readDetail() { throw new Error("Synthetic detail unavailable"); },
  }, "<html>synthetic</html>");
  const client = new Client({ name: "unavailable-source-host", version: "1" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide); await client.connect(clientSide);
  try {
    const opened = await client.callTool({ name: "trace_open", arguments: {}, _meta: { threadId: "synthetic-source" } });
    assert.notEqual(opened.isError, true);
    assert.equal(reads, 0);
    assert.equal((opened.structuredContent as { session: { id: string } }).session.id, "synthetic-source");
    const token = (opened._meta?.binding as { token: string }).token;
    const timeline = await client.callTool({ name: "trace_timeline", arguments: { token } });
    assert.equal(timeline.isError, true);
    assert.match(JSON.stringify(timeline.content), /Synthetic source unavailable/);
    assert.equal(reads, 1);
  } finally { await client.close(); await server.close(); }
});
