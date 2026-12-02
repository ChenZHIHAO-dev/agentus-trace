import { readFile } from "node:fs/promises";
import path from "node:path";
import { homedir } from "node:os";
import type { UpdateInfoDTO } from "../core/contracts.js";
import { VERSION } from "../core/version.js";

export const RELEASES_URL = "https://github.com/ChenZHIHAO-dev/agentus-trace/releases";
const API = "https://api.github.com/repos/ChenZHIHAO-dev/agentus-trace/releases?per_page=30";
export interface ReleaseInfo { version: string; prerelease: boolean; url: string; archive: string; checksum: string; warning?: string; }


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

/** 只依据HTTP头区分限流与普通拒绝，不把所有403都归为网络中断。 */
export function releaseHttpError(response: Response, phase: string): Error {
  const limited = response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after");
  const reset = Number(response.headers.get("x-ratelimit-reset"));
  const after = response.headers.get("retry-after");
  const wait = after ? `请在${after}秒后重试。` : reset > 0 ? `请在${new Date(reset * 1000).toISOString()}之后重试。` : "请稍后重试，不要连续点击。";
  return new Error(`${phase}：HTTP ${response.status}。` + (limited ? "GitHub请求受到限流。" + wait : response.status === 403 ? "访问被拒绝，可能来自GitHub或代理/网关策略；不能据此认定断网。请检查连接，或在浏览器下载Release插件包。" : "请稍后重试，或在浏览器下载Release插件包。"));
}
export function releaseNetworkError(error: unknown, phase: string): Error {
  const code = (error as {cause?: {code?: string}})?.cause?.code;
  return new Error(`${phase}：连接未完成${code ? "（" + code + "）" : ""}。请检查GitHub连接/代理后重试，或从浏览器下载Release包。`);
}
/** 请求仅携带固定仓库信息；不读取或发送聊天、文件路径、认证配置。 */
export async function latestRelease(fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<ReleaseInfo> {
  const timeout = AbortSignal.timeout(15_000);
  const requestSignal = signal ? AbortSignal.any([timeout, signal]) : timeout;
  const response = await fetcher(API, { headers: { Accept: "application/vnd.github+json", "User-Agent": "agentus-trace-update" }, signal: requestSignal }).catch(error => { throw releaseNetworkError(error, "检查更新 api.github.com"); });
  if (!response.ok) throw releaseHttpError(response, "检查更新 api.github.com");
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Error("GitHub 返回的发行信息格式不正确。");
  let warning: string | undefined;
  // 列表可能短暂落后于公开标签；源码版本本身不能证明已发布，必须复核tag。
  try {
    const source = await fetcher("https://raw.githubusercontent.com/ChenZHIHAO-dev/agentus-trace/main/package.json", { signal: requestSignal });
    if (!source.ok) warning = releaseHttpError(source, "复核版本 raw.githubusercontent.com").message;
    const info = source.ok ? await source.json() : {};
    if (typeof info.version === "string" && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(info.version) && !data.some((item) => item?.tag_name === "v" + info.version && !item.draft)) {
      const tag = await fetcher("https://api.github.com/repos/ChenZHIHAO-dev/agentus-trace/releases/tags/v" + info.version, { signal: requestSignal });
      if (!tag.ok && tag.status !== 404) warning = releaseHttpError(tag, "复核发行标签").message;
      if (tag.ok) { const published = await tag.json(); if (!published.draft && published.tag_name === "v" + info.version) data.push(published); }
    }
  } catch { warning = "候选版本复核未完成，当前仅有发行列表信息，暂不能确认已是最新。"; }
  const releases = data.filter(r => r && !r.draft && typeof r.tag_name === "string" && /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(r.tag_name));
  releases.sort((a, b) => compareVersions(b.tag_name.slice(1), a.tag_name.slice(1)));
  const release = releases[0];
  if (!release) throw new Error("还没有可用的已发布插件版本。");
  const version = release.tag_name.slice(1), prefix = `agentus-trace-${version}`;
  if (![prefix + ".zip", prefix + ".sha256"].every(name => release.assets?.some((asset: { name?: string }) => asset.name === name))) throw new Error(`v${version} 的插件包或校验和尚未上传完整，请稍后重试。`);
  // 下载地址由固定仓库/受限版本构造，不执行API返回的任意地址。
  const download = RELEASES_URL + `/download/v${version}/`;
  return { warning, version, prerelease: release.prerelease === true, url: RELEASES_URL + `/tag/v${version}`, archive: download + prefix + ".zip", checksum: download + prefix + ".sha256" };
}
export function installedUpdateCommand(): string {
  const script = path.join(process.env.CODEX_HOME || path.join(homedir(), ".codex"), "agentus-trace/update.mjs");
  return "node " + (process.platform === "win32" ? "'" + script.replaceAll("'", "''") + "'" : "'" + script.replaceAll("'", "'\\''") + "'");
}
export async function checkRelease(command: string = installedUpdateCommand(), fetcher: typeof fetch = fetch, signal?: AbortSignal, readJob: () => Promise<unknown> = async () => { try {
    const folder = path.join(process.env.CODEX_HOME || path.join(homedir(), ".codex"), "agentus-trace");
    const job = JSON.parse(await readFile(path.join(folder, "update-status.json"), "utf8"));
    if (job.state === "succeeded") {
      const installed = JSON.parse(await readFile(path.join(folder, "marketplace/plugins/agentus-trace/.codex-plugin/plugin.json"), "utf8"));
      if (installed.version !== job.version) return undefined;
    }
    return job;
  } catch { return undefined; } }): Promise<UpdateInfoDTO> {
  const release = await latestRelease(fetcher, signal);
  const saved = await readJob() as {id?: string; version?: string; state?: string; message?: string} | undefined;
  const job = saved && /^[0-9a-f-]{36}$/.test(saved.id ?? "") && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(saved.version ?? "") && ["running", "succeeded"].includes(saved.state ?? "") && compareVersions(saved.version!, VERSION) > 0 ? saved as import("../core/contracts.js").UpdateJobDTO : undefined;
  return { job, warning: release.warning, runningVersion: VERSION, latestVersion: release.version, available: compareVersions(release.version, VERSION) > 0, prerelease: release.prerelease, url: release.url, command };
}
