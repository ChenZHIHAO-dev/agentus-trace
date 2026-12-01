import { createHash } from "node:crypto";
import type { ArtifactFact, OperationFact, OperationKind, RuntimeHandle, TraceDetailDTO } from "../../core/contracts.js";

type Row = Record<string, unknown>;
const object = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const text = (value: unknown): string => typeof value === "string" ? value : "";
const labels: Record<OperationKind, string> = { read: "读取", search: "检索", edit: "修改", verify: "验证", delegate: "分派", wait: "等待", plan: "已记录计划", command: "执行命令", orchestration: "工具编排", other: "其他操作" };
function serialized(value: unknown): string { return typeof value === "string" ? value : JSON.stringify(value) ?? ""; }
/** 只解析已执行工具的命令参数；引号内内容保持为一个参数，不递归解析脚本、替换表达式或heredoc。 */
function commandTokens(command: string): string[] | undefined {
  if (command.length > 8192 || /[\r\n]|<<|\$\(|`\(/.test(command)) return undefined;
  const tokens: string[] = []; let token = "", quote = "";
  for (let i = 0; i < command.length; i++) {
    const ch = command[i]!;
    if (quote) { if (ch === quote) quote = ""; else token += ch; }
    else if (ch === "'" || ch === '"') quote = ch;
    else if (/[;|&<>]/.test(ch)) return undefined;
    else if (/\s/.test(ch)) { if (token) { tokens.push(token); token = ""; } }
    else token += ch;
  }
  if (quote) return undefined;
  if (token) tokens.push(token); return tokens;
}
function pathKey(path: string, cwd: string): string {
  let value = path.replace(/\\/g, "/");
  if (!/^(?:[A-Za-z]:\/|\/)/.test(value)) value = (cwd ? cwd.replace(/\\/g, "/").replace(/\/$/, "") + "/" : "") + value;
  const parts: string[] = [];
  for (const part of value.split("/")) { if (part === "." || !part) continue; if (part === ".." && parts.length && parts.at(-1) !== "..") parts.pop(); else parts.push(part); }
  const result = (value.startsWith("/") ? "/" : "") + parts.join("/");
  return /^[A-Za-z]:/.test(result) ? result.toLowerCase() : result;
}
function runtimeHandle(value: unknown): RuntimeHandle | undefined {
  const row = object(value), body = serialized(value);
  const cell = /Script running with cell ID\s+([\w-]+)/.exec(body)?.[1];
  if (cell) return { kind: "cell", id: cell };
  const terminal = row.session_id ?? /Process running with session ID\s+([\w-]+)/.exec(body)?.[1];
  return terminal !== undefined ? { kind: "terminal", id: String(terminal) } : undefined;
}
/** 有限、保守的语义提取；路径只是参数/补丁证据，不读取磁盘，也不据此确认文件实际内容。 */
export function describeOperation(detail: TraceDetailDTO, contextCwd = ""): OperationFact | undefined {
  const event = detail.event, input = object(detail.input), output = object(detail.output);
  const name = (event.toolName ?? "").split(".").at(-1)!.toLowerCase();
  const planValue = input.plan ?? output.plan;
  if (event.kind !== "tool" && !Array.isArray(planValue)) return undefined;
  const cwd = text(input.workdir) || text(input.cwd) || contextCwd;
  let kind: OperationKind = "other";
  const artifacts: ArtifactFact[] = [];
  const add = (path: string, action: ArtifactFact["action"], origin: ArtifactFact["origin"]) => {
    if (!path || path.length > 1024 || /^\w+:\/\//.test(path) || path.includes("\n") || artifacts.length >= 64) return;
    const key = pathKey(path, cwd);
    if (!artifacts.some(a => a.key === key && a.action === action)) artifacts.push({ key, path, action, origin });
  };
  const directCommand = /^(exec_command|command_execution|shell|bash|run_command)$/.test(name);
  const argv = directCommand && Array.isArray(detail.input) ? detail.input.map(String) : undefined;
  const command = typeof input.cmd === "string" ? input.cmd : typeof input.command === "string" ? input.command : Array.isArray(input.command) ? input.command.map(String).join(" ") : argv ? argv.map(arg => /\s/.test(arg) ? JSON.stringify(arg) : arg).join(" ") : directCommand ? text(detail.input) : "";
  // exec是编排代码而非子调用证据：不扫描其中tools.xxx或命令字符串。
  if (name === "exec" && !command) kind = "orchestration";
  else if (/^(spawn_agent|send_message|followup_task|create_agent)$/.test(name)) kind = "delegate";
  else if (/^(wait|wait_agent|wait_agents|write_stdin|sleep)$/.test(name)) kind = "wait";
  else if (/^(update_plan|plan_update)$/.test(name) || Array.isArray(planValue)) kind = "plan";
  else if (/^(apply_patch|patch_apply|file_change)$/.test(name)) {
    kind = "edit";
    const patch = typeof detail.input === "string" ? detail.input : text(input.patch) || text(input.input);
    for (const line of patch.split(/\r?\n/)) {
      const match = /^\*\*\* (Update File|Add File|Delete File|Move to):\s*(.+)$/.exec(line);
      if (match) add(match[2]!.trim(), match[1] === "Delete File" ? "delete" : match[1] === "Add File" || match[1] === "Move to" ? "create" : "edit", "patch");
    }
    const changes = input.changes ?? output.changes ?? (Object.keys(input).some(k => /[./\\]/.test(k)) ? input : undefined);
    if (Array.isArray(changes)) for (const change of changes) { const c = object(change); add(text(c.path) || text(c.filePath), "edit", "patch"); }
    else for (const [path, change] of Object.entries(object(changes))) {
      const c = object(change); const changeKind = text(c.type) || text(c.kind);
      add(path, /delete/i.test(changeKind) ? "delete" : /add|create/i.test(changeKind) ? "create" : "edit", "patch");
    }
  } else if (/^(read_file|read|view_file|open_file)$/.test(name)) {
    kind = "read"; add(text(input.path) || text(input.file_path) || text(input.filePath), "read", "tool-argument");
  } else if (/^(write_file|edit_file|replace_in_file|delete_file)$/.test(name)) {
    kind = "edit"; add(text(input.path) || text(input.file_path) || text(input.filePath), name === "delete_file" ? "delete" : "edit", "tool-argument");
  } else if (/search|grep|glob|fetch|browse/.test(name)) kind = "search";
  let words: string[] | undefined;
  if (command && kind !== "orchestration") {
    kind = "command"; words = argv ?? commandTokens(command);
    if (words?.length) {
      const executable = words[0]!.replace(/\\/g, "/").split("/").at(-1)!.replace(/\.(exe|cmd)$/i, "").toLowerCase();
      const args = words.slice(1), lower = args.map(x => x.toLowerCase());
      const script = lower[0] === "run" ? lower[1] : lower[0];
      const verify = /^(npm|pnpm|yarn|bun)$/.test(executable) && /^(test|check|typecheck|build|lint|verify)(?:[:\-].*)?$/.test(script ?? "")
        || /^(pytest|ctest|tsc|vitest|jest|ruff)$/.test(executable)
        || executable === "cargo" && /^(test|check|clippy)$/.test(lower[0] ?? "")
        || executable === "go" && lower[0] === "test" || executable === "dotnet" && lower[0] === "test"
        || /^python(?:3(?:\.\d+)?)?$/.test(executable) && lower[0] === "-m" && /^(pytest|unittest)$/.test(lower[1] ?? "")
        || executable === "node" && lower.includes("--test")
        || executable === "npx" && /^(tsc|vitest|jest|eslint)$/.test(lower[0] ?? "");
      if (verify) kind = "verify";
      else if (/^(cat|head|tail|type|get-content|gc)$/.test(executable)) kind = "read";
      else if (/^(rg|grep|find|findstr|select-string)$/.test(executable)) kind = "search";
      else if (/^(set-content|add-content|out-file|remove-item)$/.test(executable)) kind = "edit";
      if (["read", "search", "edit", "verify"].includes(kind)) {
        let skip = false, patternSeen = false;
        const optionsWithValue = new Set(["-g", "--glob", "-t", "--type", "--type-not", "--max-count", "-n", "--max-workers", "-encoding"]);
        for (let i = 0; i < args.length; i++) {
          const arg = args[i]!;
          if (skip) { skip = false; continue; }
          if (optionsWithValue.has(arg.toLowerCase()) && !(executable === "rg" && arg === "-n")) { skip = true; continue; }
          if (arg.startsWith("-") || ["run", "test", "check", "build", "-m", "pytest", "unittest"].includes(arg)) continue;
          if (kind === "search" && !lower.includes("--files") && !patternSeen) { patternSeen = true; continue; }
          if (/[/\\]|\.[\w-]+$/.test(arg) && !/[{}()$`]/.test(arg)) add(arg, kind === "edit" ? executable === "remove-item" ? "delete" : "edit" : "read", "command-argument");
        }
      }
    }
  }
  const fact: OperationFact = { kind, label: labels[kind], artifacts, ...(cwd ? { cwd } : {}), ...(command ? { command: command.slice(0, 600) } : {}) };
  if (Array.isArray(planValue)) fact.plan = planValue.slice(0, 24).flatMap(value => {
    const item = object(value), status = text(item.status);
    return text(item.step) && ["pending", "in_progress", "completed"].includes(status) ? [{ step: text(item.step).slice(0, 400), status: status as "pending" | "in_progress" | "completed" }] : [];
  });
  if (event.kind === "tool") {
    fact.invocationRecorded = event.sourceTypes?.some(type => /function_call$|custom_tool_call$|_begin$|:item_started:/.test(type)) ?? false;
    // 完整参数生成指纹，不用截短后的命令前缀判断重试。
    if (detail.input !== undefined && !event.truncated) fact.signature = createHash("sha256").update((event.toolName ?? "") + "\0" + cwd + "\0" + serialized(detail.input)).digest("hex");
    if (artifacts.length) fact.relatedKey = kind + ":" + (event.toolName ?? "") + ":" + artifacts.map(a => a.key).sort().join("|");
    fact.handle = runtimeHandle(detail.output);
    if (name === "wait" && input.cell_id !== undefined) fact.waitFor = { kind: "cell", id: String(input.cell_id) };
    if (name === "write_stdin" && input.session_id !== undefined) fact.waitFor = { kind: "terminal", id: String(input.session_id) };
    const agent = input.agent_id ?? input.target;
    if (/^(wait_agent|wait_agents)$/.test(name) && (typeof agent === "string" || typeof agent === "number")) fact.waitFor = { kind: "agent", id: String(agent) };
    if (kind === "wait") {
      const ids = input.ids ?? input.agent_ids;
      if (Array.isArray(ids) && ids.length && ids.every(value => typeof value === "string")) fact.label = "等待Agent " + ids.slice(0, 2).join(", ").slice(0, 120) + (ids.length > 2 ? ` 等${ids.length}个` : "");
      else if (fact.waitFor) fact.label = (fact.waitFor.kind === "agent" ? "等待Agent " : fact.waitFor.kind === "cell" ? "等待代码单元 " : "等待终端 ") + fact.waitFor.id.slice(0, 120);
    }
  }
  return fact;
}
