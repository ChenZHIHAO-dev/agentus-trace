import { tmpdir } from "node:os";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, access, mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { zipSync, strToU8 } from "fflate";
import { compareVersions, latestRelease, checkRelease, releaseHttpError } from "../src/updates/releases.js";
import { unpackRelease, updatePlugin } from "../src/updates/install-update.js";

function release(version = "99.0.0", prerelease = true) {
  return { tag_name: "v" + version, prerelease, draft: false, assets: [{ name: `agentus-trace-${version}.zip` }, { name: `agentus-trace-${version}.sha256` }] };
}
function archive(file = "scripts/install.mjs") {
  const zip = zipSync({ ["agentus-trace-99.0.0/" + file]: strToU8("// synthetic installer"), "agentus-trace-99.0.0/.codex-plugin/plugin.json": strToU8(JSON.stringify({ name: "agentus-trace", version: "99.0.0" })) });
  return { zip, hash: createHash("sha256").update(zip).digest("hex") + "  agentus-trace-99.0.0.zip\n" };
}
function source(data = archive()) {
  const urls: string[] = [];
  const fetcher: typeof fetch = async input => {
    const url = String(input); urls.push(url);
    if (url.endsWith("main/package.json")) return Response.json({});
    return url.includes("api.github.com") ? Response.json([release()]) : url.endsWith(".sha256") ? new Response(data.hash) : new Response(data.zip.slice().buffer as ArrayBuffer);
  };
  return { fetcher, urls };
}
test("数字版本比较，忽略草稿、按版本选择预发布，不采用API的任意下载地址", async () => {
  assert.ok(compareVersions("0.1.10", "0.1.9") > 0); assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
  const result = await latestRelease(async () => Response.json([release("0.1.9", false), { ...release("99.0.0"), draft: true }, release("0.1.10")]));
  assert.equal(result.version, "0.1.10"); assert.equal(result.prerelease, true);
  assert.equal(result.archive, "https://github.com/ChenZHIHAO-dev/agentus-trace/releases/download/v0.1.10/agentus-trace-0.1.10.zip");
});
test("限流/不完整资产明确报错，版本检查不下载包也不携带聊天正文", async () => {
  await assert.rejects(latestRelease(async () => new Response("", { status: 403 })), /HTTP 403/);
  await assert.rejects(latestRelease(async () => Response.json([{ ...release(), assets: [] }])), /尚未上传完整/);
  const f = source(); const result = await checkRelease("synthetic-command", f.fetcher, undefined, async () => undefined);
  assert.equal(f.urls.length, 2); assert.equal(result.available, true); assert.equal(result.command, "synthetic-command");
  assert.match(f.urls[0], /^https:\/\/api.github.com\/repos\/ChenZHIHAO-dev\/agentus-trace\/releases\?per_page=30$/);
});
test("更新先校验SHA256，拒绝损坏压缩包和路径穿越", () => {
  const f = archive(); assert.ok(unpackRelease(f.zip, f.hash, "99.0.0"));
  assert.throws(() => unpackRelease(f.zip, "0".repeat(64) + "  agentus-trace-99.0.0.zip", "99.0.0"), /SHA256/);
  for (const name of ["../outside.mjs", "C:/outside.mjs", "dir/../../outside.mjs", "dir\\outside.mjs"]) {
    const invalid = archive(name); assert.throws(() => unpackRelease(invalid.zip, invalid.hash, "99.0.0"), /不安全/);
  }
});
test("只检查及没有更高版本都不执行下载/安装", async () => {
  for (const options of [{ checkOnly: true }, { currentVersion: "99.0.0" }]) {
    const f = source(); let installed = false;
    await updatePlugin({ ...options, fetcher: f.fetcher, runInstall: () => { installed = true; }, log() {} });
    assert.equal(f.urls.length, 2); assert.equal(installed, false);
  }
});
test("完整更新复用安装器，成功/失败均清理临时目录且不谎报成功", async () => {
  for (const fail of [false, true]) {
    const f = source(); let folder = ""; const logs: string[] = [];
    const pending = updatePlugin({ fetcher: f.fetcher, log: text => logs.push(text), runInstall: directory => { folder = directory; if (fail) throw new Error("synthetic install failed"); } });
    if (fail) await assert.rejects(pending, /synthetic install failed/); else await pending;
    assert.ok(folder); await assert.rejects(access(folder));
    assert.equal(logs.some(text => text.includes("更新并验证成功")), !fail);
    assert.equal(f.urls.length, 4);
  }
});


test("面板指定的版本改变时停止安装", async () => {
  const f = source(); let installed = false;
  await assert.rejects(updatePlugin({ expectedVersion: "98.0.0", fetcher: f.fetcher, runInstall: () => { installed = true; }, log() {} }), /版本已变化/);
  assert.equal(installed, false); assert.equal(f.urls.length, 2);
});


test("published tag can supersede a stale release list; unpublished source cannot", async () => {
  for (const published of [true, false]) {
    const fetcher: typeof fetch = async input => {
      const url = String(input);
      if (url.endsWith("package.json")) return Response.json({version:"0.1.12"});
      if (url.includes("/tags/")) return published ? Response.json(release("0.1.12")) : new Response("",{status:404});
      return Response.json([release("0.1.10")]);
    };
    assert.equal((await latestRelease(fetcher)).version,published?"0.1.12":"0.1.10");
  }
});


test("403 distinguishes rate limiting from an unclassified refusal", () => {
  assert.match(releaseHttpError(new Response("",{status:403,headers:{"x-ratelimit-remaining":"0","retry-after":"60"}}),"检查更新").message,/限流.*60秒/);
  const refused=releaseHttpError(new Response("",{status:403}),"下载插件包").message;
  assert.match(refused,/下载插件包.*HTTP 403/);assert.match(refused,/不能据此认定断网/);
});

test("saved successful update survives reopening as pending reload metadata", async () => {
  const f=source();const job={id:"00000000-0000-4000-8000-000000000000",version:"99.0.0",state:"succeeded",message:"verified"};
  const info=await checkRelease("synthetic",f.fetcher,undefined,async()=>job);
  assert.equal(info.job?.state,"succeeded");assert.equal(info.job?.version,"99.0.0");
});

test("failed candidate verification never asserts the version is latest", async () => {
  const fetcher: typeof fetch=async input=>String(input).endsWith('package.json')?new Response('',{status:403}):Response.json([release('0.0.1')]);
  const info=await checkRelease('synthetic',fetcher,undefined,async()=>undefined);
  assert.equal(info.available,false);assert.match(info.warning!,/HTTP 403/);
});


test("restart metadata is restored only when the successful job matches installation", async () => {
  const home=await mkdtemp(path.join(tmpdir(),'agentus-restart-state-')), previous=process.env.CODEX_HOME;
  process.env.CODEX_HOME=home;
  try {
    const folder=path.join(home,'agentus-trace'), manifest=path.join(folder,'marketplace/plugins/agentus-trace/.codex-plugin/plugin.json');
    await mkdir(path.dirname(manifest),{recursive:true});
    await writeFile(path.join(folder,'update-status.json'),JSON.stringify({id:'00000000-0000-4000-8000-000000000000',version:'99.0.0',state:'succeeded',message:'verified'}));
    await writeFile(manifest,JSON.stringify({version:'99.0.0'}));
    assert.equal((await checkRelease('synthetic',source().fetcher)).job?.state,'succeeded');
    await writeFile(manifest,JSON.stringify({version:'98.0.0'}));
    assert.equal((await checkRelease('synthetic',source().fetcher)).job,undefined);
  }finally{if(previous===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=previous;await rm(home,{recursive:true,force:true});}
});
