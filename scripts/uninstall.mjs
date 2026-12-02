import { uninstall } from "./uninstall-core.mjs";
export { uninstall };
import path from "node:path";
import { fileURLToPath } from "node:url";
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { parseArgs } = await import("node:util");
    const { values } = parseArgs({ options: { home: { type: "string" }, codex: { type: "string" } } });
    const location = path.dirname(fileURLToPath(import.meta.url));
    await uninstall({ home: values.home || (path.basename(location) === "agentus-trace" ? path.dirname(location) : undefined), codex: values.codex });
  } catch(error) { console.error("❌ [卸载未完成] " + error.message + "\n不会强杀进程；若文件被占用，待任务结束、完整退出桌面后，从下载包再运行dist/uninstall.mjs。"); process.exitCode = 1; }
}
