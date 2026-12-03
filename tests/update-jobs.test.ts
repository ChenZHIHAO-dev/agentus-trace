import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { startUpdateJob, readUpdateJob } from "../src/updates/jobs.js";

test("独立更新任务拒绝重复启动，返回成功/进程失败且不读其他任务", { timeout: 10000 }, async () => {
  const home = await mkdtemp(path.join(tmpdir(), "agentus-job-test-")), previous = process.env.CODEX_HOME, originalFetch = globalThis.fetch;
  process.env.CODEX_HOME = home;
  globalThis.fetch = async () => Response.json([{ tag_name: "v99.0.0", assets: [{ name: "agentus-trace-99.0.0.zip" }, { name: "agentus-trace-99.0.0.sha256" }] }]);
  await mkdir(path.join(home, "agentus-trace"));
  try {
    const script = path.join(home, "agentus-trace/update.mjs");
    // 模拟正式更新器的原子替换；直接覆盖会让并发轮询读到空文件或半段 JSON。
    await writeFile(script, `
      import {writeFile, rename} from 'node:fs/promises';
      import path from 'node:path';
      const id = process.argv[process.argv.indexOf('--job') + 1];
      const target = path.join(process.env.CODEX_HOME, 'agentus-trace/update-status.json');
      const temporary = target + '.' + process.pid + '.tmp';
      await writeFile(temporary, JSON.stringify({id, version:'99.0.0', state:'succeeded', message:'synthetic complete'}));
      await rename(temporary, target);
    `);
    const results = await Promise.allSettled([startUpdateJob("99.0.0"), startUpdateJob("99.0.0")]);
    assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
    const job = (results.find(r => r.status === "fulfilled") as PromiseFulfilledResult<Awaited<ReturnType<typeof startUpdateJob>>>).value;
    let status = await readUpdateJob(job.id);
    for (let i = 0; i < 100 && status.state === "running"; i++) { await new Promise(r => setTimeout(r,20)); status = await readUpdateJob(job.id); }
    assert.equal(status.state, "succeeded");
    await assert.rejects(readUpdateJob("foreign-job"), /不可用/);
    assert.equal((await startUpdateJob("99.0.0")).id, job.id);
    await rm(path.join(home,"agentus-trace/update-status.json"));
    await writeFile(script,"process.exit(1);");
    const failed = await startUpdateJob("99.0.0");
    let result = await readUpdateJob(failed.id);
    for (let i = 0; i < 100 && result.state === "running"; i++) { await new Promise(r => setTimeout(r,20)); result = await readUpdateJob(failed.id); }
    assert.equal(result.state,"failed");
  } finally {
    globalThis.fetch = originalFetch; if(previous===undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME=previous;
    assert.equal(path.dirname(home),path.resolve(tmpdir())); assert.ok(path.basename(home).startsWith("agentus-job-test-")); await rm(home,{recursive:true,force:true});
  }
});
