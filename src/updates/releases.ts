import path from "node:path";
import { homedir } from "node:os";
import type { UpdateInfoDTO } from "../core/contracts.js";
import { VERSION } from "../core/version.js";

export const RELEASES_URL = "https://github.com/ChenZHIHAO-dev/agentus-trace/releases";
const API = "https://api.github.com/repos/ChenZHIHAO-dev/agentus-trace/releases?per_page=30";
export interface ReleaseInfo { version: string; prerelease: boolean; url: string; archive: string; checksum: string; }


/** 本项目发布使用三段数字版本；只比较版本，不依赖发布时间或 /latest 的稳定版筛选。 */
export function compareVersions(a: string, b: string): number {
  const parse = (s: string) => {
    if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(s)) throw new Error("不支持的版本格式：" + s);
    return s.split(".").map(Number);
  };
  const left = parse(a), right = parse(b);
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return left[i] - right[i];
  return 0;
}

/** 请求仅携带固定仓库信息；不读取或发送聊天、文件路径、认证配置。 */
export async function latestRelease(fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<ReleaseInfo> {
  const timeout = AbortSignal.timeout(15_000);
  const requestSignal = signal ? AbortSignal.any([timeout, signal]) : timeout;
  const response = await fetcher(API, { headers: { Accept: "application/vnd.github+json", "User-Agent": "agentus-trace-update" }, signal: requestSignal });
  if (!response.ok) throw new Error(`无法检查更新：GitHub HTTP ${response.status}。请稍后重试或打开 Releases。`);
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Error("GitHub 返回的发行信息格式不正确。");
  // 列表可能短暂落后于公开标签；源码版本本身不能证明已发布，必须复核tag。
  try {
    const source = await fetcher("https://raw.githubusercontent.com/ChenZHIHAO-dev/agentus-trace/main/package.json", { signal: requestSignal });
    const info = source.ok ? await source.json() : {};
    if (typeof info.version === "string" && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(info.version) && !data.some((item) => item?.tag_name === "v" + info.version && !item.draft)) {
      const tag = await fetcher("https://api.github.com/repos/ChenZHIHAO-dev/agentus-trace/releases/tags/v" + info.version, { signal: requestSignal });
      if (tag.ok) { const published = await tag.json(); if (!published.draft && published.tag_name === "v" + info.version) data.push(published); }
    }
  } catch { /* 未发布源码或网络不可用时，仍使用已获得的发行列表。 */ }
  const releases = data.filter(r => r && !r.draft && typeof r.tag_name === "string" && /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(r.tag_name));
  releases.sort((a, b) => compareVersions(b.tag_name.slice(1), a.tag_name.slice(1)));
  const release = releases[0];
  if (!release) throw new Error("还没有可用的已发布插件版本。");
  const version = release.tag_name.slice(1), prefix = `agentus-trace-${version}`;
  if (![prefix + ".zip", prefix + ".sha256"].every(name => release.assets?.some((asset: { name?: string }) => asset.name === name))) throw new Error(`v${version} 的插件包或校验和尚未上传完整，请稍后重试。`);
  // 下载地址由固定仓库/受限版本构造，不执行API返回的任意地址。
  const download = RELEASES_URL + `/download/v${version}/`;
  return { version, prerelease: release.prerelease === true, url: RELEASES_URL + `/tag/v${version}`, archive: download + prefix + ".zip", checksum: download + prefix + ".sha256" };
}
export function installedUpdateCommand(): string {
  const script = path.join(process.env.CODEX_HOME || path.join(homedir(), ".codex"), "agentus-trace/update.mjs");
  return "node " + (process.platform === "win32" ? "'" + script.replaceAll("'", "''") + "'" : "'" + script.replaceAll("'", "'\\''") + "'");
}
export async function checkRelease(command: string = installedUpdateCommand(), fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<UpdateInfoDTO> {
  const release = await latestRelease(fetcher, signal);
  return { runningVersion: VERSION, latestVersion: release.version, available: compareVersions(release.version, VERSION) > 0, prerelease: release.prerelease, url: release.url, command };
}
