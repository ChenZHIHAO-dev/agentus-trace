import { spawn, type ChildProcess } from "node:child_process";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { homedir } from "node:os";
import { latestRelease, compareVersions } from "./releases.js";
import { VERSION } from "../core/version.js";
import type { UpdateJobDTO } from "../core/contracts.js";

const launchedPids = new Map<string, number>();
export function updateDirectory(): string { return path.join(process.env.CODEX_HOME || path.join(homedir(), ".codex"), "agentus-trace"); }
export async function saveUpdateJob(job: UpdateJobDTO): Promise<void> {
  await mkdir(updateDirectory(), { recursive: true });
  const target = path.join(updateDirectory(), "update-status.json"), temporary = target + `.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(job)); await rename(temporary, target);
}
export async function readUpdateJob(id: string): Promise<UpdateJobDTO> {
  const job: UpdateJobDTO = JSON.parse(await readFile(path.join(updateDirectory(), "update-status.json"), "utf8"));
  if (job.id !== id) throw new Error("该更新记录已不可用，请重新检查版本。");
  const pid = job.pid ?? launchedPids.get(id);
  if (job.state !== "running") launchedPids.delete(id);
  if (job.state === "running" && pid) {
    try { process.kill(pid, 0); } catch {
      // 读取期间进程可能刚写完成功状态再退出，先复读，避免把成功误判为失败。
      const latest: UpdateJobDTO = JSON.parse(await readFile(path.join(updateDirectory(), "update-status.json"), "utf8"));
      launchedPids.delete(id);
      if (latest.id === id && latest.state !== "running") return latest;
      return { ...job, state: "failed", message: "更新进程已退出，未获得完成确认；请重新检查版本或使用终端更新。" };
    }
  }
  return job;
}
let launching = false;
/** 用户点击才启动独立的一次性更新器；无管道句柄，不阻止MCP服务随宿主退出。 */
export async function startUpdateJob(expected: string): Promise<UpdateJobDTO> {
  if (launching) throw new Error("正在准备更新，请稍候。");
  launching = true;
  try {
    try {
      const previous = JSON.parse(await readFile(path.join(updateDirectory(), "update-status.json"), "utf8"));
      const active = await readUpdateJob(previous.id); if (active.state === "running" || active.state === "succeeded" && active.version === expected) return active;
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    const release = await latestRelease();
    if (release.version !== expected) throw new Error("发布版本已变化，请重新检查后更新。");
    if (compareVersions(expected, VERSION) <= 0) throw new Error("当前已经是最新版本。");
    const script = path.join(updateDirectory(), "update.mjs"); await readFile(script);
    const job: UpdateJobDTO = { id: randomUUID(), version: expected, state: "running", message: "正在下载、校验并安装…" };
    await saveUpdateJob(job);
    let child: ChildProcess;
    try { child = spawn(process.execPath, [script, "--job", job.id, "--expected", expected], { detached: true, stdio: "ignore", windowsHide: true });
    await new Promise<void>((resolve, reject) => { child.once("spawn", resolve); child.once("error", reject); });
    child.unref(); job.pid = child.pid;
    // worker自行写入PID/进度；父进程不能在spawn后用旧running状态覆盖worker结果。
    if (child.pid) launchedPids.set(job.id, child.pid);
    while (launchedPids.size > 8) launchedPids.delete(launchedPids.keys().next().value!);
    } catch (error) { await saveUpdateJob({ ...job, state: "failed", message: String(error) }); throw error; }
    return job;
  } finally { launching = false; }
}
