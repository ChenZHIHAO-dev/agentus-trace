import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const envValue = (env, name) => Object.entries(env).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];

/** 直接用Node运行npm入口，不经过PowerShell的npm.ps1或cmd字符串拼接。 */
export function findNpm({ node = process.execPath, env = process.env, platform = process.platform, exists = existsSync } = {}) {
  const p = platform === "win32" ? path.win32 : path.posix;
  const folder = p.dirname(node);
  const candidates = [env.npm_execpath, p.join(folder, "node_modules/npm/bin/npm-cli.js"), p.join(folder, "../lib/node_modules/npm/bin/npm-cli.js")];
  const entry = candidates.find(file => file && /\.[cm]?js$/i.test(file) && exists(file));
  if (!entry) throw new Error("源码构建需要npm。请安装带npm的Node.js 24+，或改用Release预构建插件包。");
  return { command: node, args: [entry] };
}

/** 只检查PATH、当前用户桌面安装位置和Store登记；不扫描磁盘或修改PATH。 */
export function findCodex({ explicit, platform = process.platform, env = process.env, node = process.execPath, exists = existsSync, run = spawnSync } = {}) {
  const p = platform === "win32" ? path.win32 : path.posix;
  const launch = file => {
    if (!exists(file)) return undefined;
    if (/\.[cm]?js$/i.test(file)) return { command: node, args: [file] };
    if (/\.(cmd|ps1)$/i.test(file)) {
      // npm安装的Codex shim：调用其JS入口，避免Windows批处理的shell语义。
      const entry = p.join(p.dirname(file), "node_modules/@openai/codex/bin/codex.js");
      return exists(entry) ? { command: node, args: [entry] } : undefined;
    }
    return { command: file, args: [] };
  };
  const probe = file => {
    const command = launch(file); if (!command) return undefined;
    const result = run(command.command, [...command.args, "--version"], { encoding: "utf8", windowsHide: true, timeout: 10_000, env });
    return !result.error && result.status === 0 && /^codex-cli\s/.test(result.stdout?.trim() ?? "") ? { ...command, version: result.stdout.trim() } : undefined;
  };
  if (explicit) {
    const result = probe(p.resolve(explicit));
    if (!result) throw new Error("指定的Codex入口无法运行：" + explicit);
    return result;
  }
  const names = platform === "win32" ? ["codex.exe", "codex.cmd"] : ["codex"];
  for (const raw of (envValue(env, "PATH") ?? "").split(platform === "win32" ? ";" : ":")) {
    const folder = raw.replace(/^"|"$/g, ""); if (!folder) continue;
    for (const name of names) { const result = probe(p.join(folder, name)); if (result) return result; }
  }
  if (platform === "win32") {
    const local = envValue(env, "LOCALAPPDATA");
    if (local) { const result = probe(p.join(local, "Programs/OpenAI/Codex/bin/codex.exe")); if (result) return result; }
    const powershell = p.join(envValue(env, "SystemRoot") ?? "C:\\Windows", "System32/WindowsPowerShell/v1.0/powershell.exe");
    // 固定只读命令，按当前用户查询Store包；不需要管理员或ExecutionPolicy变更。
    const script = "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); @(Get-AppxPackage -Name OpenAI.Codex -ErrorAction SilentlyContinue | Select-Object -ExpandProperty InstallLocation) | ConvertTo-Json -Compress";
    const query = run(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", windowsHide: true, timeout: 10_000, env });
    if (!query.error && query.status === 0 && query.stdout?.trim()) {
      let folders; try { folders = JSON.parse(query.stdout); } catch { folders = []; }
      for (const folder of [folders].flat()) if (typeof folder === "string") { const result = probe(p.join(folder, "app/resources/codex.exe")); if (result) return result; }
    }
  }
  throw new Error("未找到可运行的Codex CLI。请安装/更新Codex CLI或Windows桌面版；自定义位置可用 --codex \"完整入口路径\" 指定，无需修改系统PATH。");
}
