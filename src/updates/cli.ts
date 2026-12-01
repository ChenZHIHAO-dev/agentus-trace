import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { updatePlugin } from "./install-update.js";

try {
  if (Number(process.versions.node.split(".")[0]) < 24) throw new Error("更新需要 Node.js 24+。");
  const { values } = parseArgs({ options: { check: { type: "boolean" }, codex: { type: "string" } } });
  const location = path.dirname(fileURLToPath(import.meta.url));
  // 固定入口位于CODEX_HOME/agentus-trace；跨终端运行时仍使用安装时的数据根。
  if (path.basename(location) === "agentus-trace") process.env.CODEX_HOME = path.dirname(location);
  await updatePlugin({ checkOnly: values.check, codex: values.codex });
} catch (error) {
  console.error("❌ [更新未完成] " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}
