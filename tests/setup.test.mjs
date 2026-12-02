import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { zipSync, strToU8 } from "fflate";

test("PowerShell bootstrap handles binary checksum assets and rejects mismatches", { skip: process.platform !== "win32" }, async () => {
  const fixture = await mkdtemp(join(tmpdir(), "agentus-bootstrap-test-"));
  const source = resolve("scripts/setup.ps1");
  try {
    // ASCII also prevents a UTF-8 BOM from becoming a command in irm | iex.
    assert.ok([...await readFile(source)].every(byte => byte < 128));
    const archive = zipSync({ "agentus-trace-1.2.3/dist/manage.mjs": strToU8("// Synthetic manager") });
    await writeFile(join(fixture, "fixture.zip"), archive);
    const checksum = createHash("sha256").update(archive).digest("hex");
    for (const valid of [true, false]) {
      await writeFile(join(fixture, "fixture.sha256"), `${valid ? checksum : "0".repeat(64)}  fixture.zip`);
      const quote = value => "'" + value.replaceAll("'", "''") + "'";
      const script = `
$fixtureRoot = ${quote(fixture)}
$managerExecuted = $false
function node {
  if ($args[0] -eq '--version') { 'v24.0.0'; return }
  if (-not (Test-Path -LiteralPath $args[0])) { throw 'Missing extracted manager' }
  $script:managerExecuted = $true
  $global:LASTEXITCODE = 0
}
function Invoke-RestMethod { [pscustomobject]@{tag_name='v1.2.3';draft=$false;prerelease=$true} }
function Invoke-WebRequest {
  param($Uri,$OutFile,[switch]$UseBasicParsing)
  $asset = Join-Path $fixtureRoot $(if ($Uri.EndsWith('.sha256')) {'fixture.sha256'} else {'fixture.zip'})
  if ($OutFile) { Copy-Item -LiteralPath $asset -Destination $OutFile }
  else { [pscustomobject]@{Content=[IO.File]::ReadAllBytes($asset)} }
}
iex ([IO.File]::ReadAllText(${quote(source)}))
if ($managerExecuted -ne $${valid}) { throw 'Unexpected manager execution' }
if (Test-Path -LiteralPath $taskFolder) { throw 'Temporary folder was not removed' }
if ($global:LASTEXITCODE -ne ${valid ? 0 : 1}) { throw 'Unexpected operation status' }
'BOOTSTRAP_TEST_PASSED'
exit 0
`;
      // Let Windows PowerShell discover its own built-in modules when tests run from pwsh.
      const env = { ...process.env };
      for (const key of Object.keys(env)) if (key.toLowerCase() === "psmodulepath") delete env[key];
      const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", timeout: 30000, windowsHide: true, env });
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.match(result.stdout, /BOOTSTRAP_TEST_PASSED/);
      assert.equal(result.stderr, "");
    }
  } finally { await rm(fixture, { recursive: true, force: true }); }
});
