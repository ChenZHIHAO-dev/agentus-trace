import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { updatePlugin } from "./install-update.js";
import { saveUpdateJob } from "./jobs.js";
let job: string | undefined, expected: string | undefined;
try {
  if (Number(process.versions.node.split(".")[0]) < 24) throw new Error("更新需要 Node.js 24+。");
  const { values } = parseArgs({ options: { source: { type: "boolean" }, check: { type: "boolean" }, codex: { type: "string" }, job: { type: "string" }, expected: { type: "string" } } });
  job = values.job; expected = values.expected;
  const location = path.dirname(fileURLToPath(import.meta.url));
  if (path.basename(location) === "agentus-trace") process.env.CODEX_HOME = path.dirname(location);
  if (job) {
    if (!/^[0-9a-f-]{36}$/.test(job) || !expected) throw new Error("更新任务参数无效。");
    await saveUpdateJob({ id: job, version: expected, state: "running", pid: process.pid, message: "正在下载、校验并安装…" });
  }
  // 固定更新器仅在安装验证成功后复制，其内联版本才是已验证的安装版本。
  // 下载/源码包中的dist更新器不能把包版本当成已安装版本。
  let currentVersion = path.basename(location) === "agentus-trace" ? undefined : "0.0.0";
  if (values.source) {
    try { currentVersion = JSON.parse(await readFile(path.join(process.env.CODEX_HOME || path.join(homedir(), ".codex"), "agentus-trace/marketplace/plugins/agentus-trace/.codex-plugin/plugin.json"), "utf8")).version; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
  await updatePlugin({ currentVersion, checkOnly: values.check, codex: values.codex, expectedVersion: expected, captureOutput: !!job });
  if (job) await saveUpdateJob({ id: job, version: expected!, state: "succeeded", message: "更新已安装并验证。待任务结束后重新载入桌面以使用新版。" });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error("❌ [更新未完成] " + message);
  if (job && /^[0-9a-f-]{36}$/.test(job)) await saveUpdateJob({ id: job, version: expected ?? "", state: "failed", message });
  process.exitCode = 1;
}
