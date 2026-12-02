import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { unzipSync } from "fflate";
import { VERSION } from "../core/version.js";
import { compareVersions, latestRelease, releaseHttpError, releaseNetworkError } from "./releases.js";

async function download(url: string, maxBytes: number, fetcher: typeof fetch, phase: string): Promise<Uint8Array> {
  const response = await fetcher(url, { signal: AbortSignal.timeout(60_000) }).catch(error => { throw releaseNetworkError(error, phase); });
  if (!response.ok) throw releaseHttpError(response, phase);
  if (!response.body) throw new Error("下载内容为空。");
  const chunks: Uint8Array[] = []; let bytes = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      bytes += value.length;
      if (bytes > maxBytes) throw new Error("下载文件超过插件包大小限制。");
      chunks.push(value);
    }
  } finally { await reader.cancel(); }
  return Buffer.concat(chunks);
}

/** 先核对整个压缩包，再解压到独立临时目录；路径不得越过该目录。 */
export function unpackRelease(archive: Uint8Array, checksum: string, version: string): Record<string, Uint8Array> {
  const name = `agentus-trace-${version}`, match = /^([a-f0-9]{64})[ \t]+\*?([^\r\n]+)\r?\n?$/i.exec(checksum);
  if (!match || match[2] !== name + ".zip" || createHash("sha256").update(archive).digest("hex") !== match[1].toLowerCase()) throw new Error("SHA256 校验失败，未执行安装。");
  let bytes = 0, count = 0;
  return unzipSync(archive, { filter(file) {
    const parts = file.name.split("/");
    if (parts[0] !== name || parts.some(part => part === ".." || part === "." || part.includes(":")) || /[\\\0]/.test(file.name)) throw new Error("插件包包含不安全的文件路径。");
    bytes += file.originalSize; count++;
    if (bytes > 100 * 1024 * 1024 || count > 300) throw new Error("插件包解压大小异常。");
    return !file.name.endsWith("/");
  } });
}

interface UpdateOptions { checkOnly?: boolean; captureOutput?: boolean; codex?: string; fetcher?: typeof fetch; currentVersion?: string; expectedVersion?: string; runInstall?: (directory: string) => void; log?: (text: string) => void; }
/** 更新器只在用户运行时工作，不常驻、不退出桌面、不结束其他Agent。 */
export async function updatePlugin(options: UpdateOptions = {}): Promise<void> {
  const fetcher = options.fetcher ?? fetch, log = options.log ?? console.log;
  const current = options.currentVersion ?? VERSION;
  log(`🔎 [检查更新] Agentus Trace v${current}`);
  const release = await latestRelease(fetcher);
  if (options.expectedVersion && release.version !== options.expectedVersion) throw new Error("发布版本已变化，请重新检查后更新。");
  log(`最新发布：v${release.version}${release.prerelease ? "（预发布）" : ""}\n${release.url}`);
  if (compareVersions(release.version, current) <= 0) { if (release.warning) throw new Error(release.warning); log("✅ [无需更新] 未发现更高的已发布版本。"); return; }
  if (options.checkOnly) { log("📦 [发现新版本] 去掉 --check 可下载、校验并安装此版本。"); return; }
  log("📥 [下载更新] 获取预构建插件包和 SHA256 校验和…");
  const archive = await download(release.archive, 10 * 1024 * 1024, fetcher, "下载插件包 github.com");
  log("📥 插件包已下载，正在获取校验文件…");
  const checksum = new TextDecoder().decode(await download(release.checksum, 1024, fetcher, "下载SHA256校验文件 github.com"));
  log("🧪 正在校验SHA256并解压…");
  const files = unpackRelease(archive, checksum, release.version);
  const directory = await mkdtemp(path.join(tmpdir(), "agentus-update-"));
  try {
    for (const [name, data] of Object.entries(files)) {
      const target = path.resolve(directory, name), relative = path.relative(directory, target);
      if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("解压路径超出临时目录。");
      await mkdir(path.dirname(target), { recursive: true }); await writeFile(target, data);
    }
    const extracted = path.join(directory, `agentus-trace-${release.version}`);
    const manifest = JSON.parse(await readFile(path.join(extracted, ".codex-plugin/plugin.json"), "utf8"));
    if (manifest.name !== "agentus-trace" || manifest.version !== release.version) throw new Error("插件身份或版本不匹配，未执行安装。");
    log("✅ [校验通过] 开始调用插件安装器…");
    if (options.runInstall) options.runInstall(extracted);
    else {
      const result = spawnSync(process.execPath, [path.join(extracted, "scripts/install.mjs"), ...(options.codex ? ["--codex", options.codex] : [])], { cwd: extracted, stdio: options.captureOutput ? "pipe" : "inherit", encoding: "utf8", windowsHide: true });
      if (result.error || result.status !== 0) throw new Error(result.error?.message ?? "安装未完成：" + (result.stderr || result.stdout || "请使用终端更新查看详情。").slice(-2000));
    }
    log("✅ [更新并验证成功] v" + release.version + "。已打开的面板/服务仍可能是旧版本，待任务结束后重载桌面再确认。");
  } finally {
    // 只清理自己刚创建的临时目录；不生成备份、不删除下载源码或宿主缓存。
    if (path.dirname(directory) !== path.resolve(tmpdir()) || !path.basename(directory).startsWith("agentus-update-")) throw new Error("临时目录边界校验失败。");
    await rm(directory, { recursive: true, force: true });
  }
}
