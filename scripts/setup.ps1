# Download, verify and run the manager in a disposable directory.
# Keep this bootstrap ASCII: both PowerShell 5.1 files and irm | iex must parse it.
$agentusSavedPreference = $ErrorActionPreference
$agentusSavedProgress = $ProgressPreference
$ProgressPreference = 'SilentlyContinue'
$agentusSavedProtocol = [Net.ServicePointManager]::SecurityProtocol
$ErrorActionPreference = 'Stop'
$taskFolder = Join-Path ([IO.Path]::GetTempPath()) ('agentus-setup-' + [Guid]::NewGuid().ToString('N'))
$setupPhase = 'checking environment'
try {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 24 or newer first.' }
  $nodeMajor = [int]((& node --version).TrimStart('v').Split('.')[0])
  if ($nodeMajor -lt 24) { throw 'Node.js 24 or newer is required.' }
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $setupPhase = 'reading release list (api.github.com)'
  $releases = Invoke-RestMethod 'https://api.github.com/repos/ChenZHIHAO-dev/agentus-trace/releases?per_page=30' -TimeoutSec 15
  # Release lists can lag a newly published tag. Only trust a public, non-draft tag.
  $setupPhase = 'reading candidate version (raw.githubusercontent.com)'
  $sourceInfo = Invoke-RestMethod 'https://raw.githubusercontent.com/ChenZHIHAO-dev/agentus-trace/main/package.json' -TimeoutSec 15
  if ($sourceInfo.version -match '^[0-9]+[.][0-9]+[.][0-9]+$') {
    try {
      $publishedTag = Invoke-RestMethod ('https://api.github.com/repos/ChenZHIHAO-dev/agentus-trace/releases/tags/v' + $sourceInfo.version) -TimeoutSec 15
      if (-not $publishedTag.draft) { $releases = @($releases) + @($publishedTag) }
    } catch { Write-Host 'Source version is not publicly released yet; using published release list.' }
  }
  $release = $releases | Where-Object { -not $_.draft -and $_.tag_name -match '^v[0-9]+\.[0-9]+\.[0-9]+$' } | Sort-Object { [version]$_.tag_name.Substring(1) } -Descending | Select-Object -First 1
  if (-not $release) { throw 'No published release is available.' }
  $version = $release.tag_name.Substring(1)
  Write-Host ('[1/4] Downloading v' + $version + $(if ($release.prerelease) {' (prerelease)'} else {''}))
  New-Item -ItemType Directory -Path $taskFolder | Out-Null
  $zip = Join-Path $taskFolder 'plugin.zip'
  $base = 'https://github.com/ChenZHIHAO-dev/agentus-trace/releases/download/' + $release.tag_name + '/agentus-trace-' + $version
  $setupPhase = 'downloading plugin archive (github.com)'
  Invoke-WebRequest ($base + '.zip') -OutFile $zip -UseBasicParsing -TimeoutSec 30
  # GitHub binary assets return byte[] Content on Windows PowerShell 5.1.
  $checksumFile = Join-Path $taskFolder 'plugin.sha256'
  $setupPhase = 'downloading checksum (github.com)'
  Invoke-WebRequest ($base + '.sha256') -OutFile $checksumFile -UseBasicParsing -TimeoutSec 30
  $checksum = [IO.File]::ReadAllText($checksumFile, [Text.Encoding]::ASCII)
  $expected = ($checksum -split '\s+')[0]
  if ($expected -notmatch '^[0-9a-fA-F]{64}$' -or (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ine $expected) { throw 'SHA256 verification failed. The manager was not executed.' }
  Write-Host '[2/4] SHA256 verified. Extracting temporary package...'
  Expand-Archive -LiteralPath $zip -DestinationPath $taskFolder
  $manager = Join-Path $taskFolder ('agentus-trace-' + $version + '/dist/manage.mjs')
  if (-not (Test-Path -LiteralPath $manager)) { throw 'This release has no unified manager; version 0.1.9 or newer is required.' }
  Write-Host '[3/4] Opening manager. No installation changes until you choose an action.'
  & node $manager
  if ($LASTEXITCODE -ne 0) { throw 'The operation did not complete. See the message above.' }
} catch {
  Write-Host ('[ERROR] ' + $setupPhase + ': ' + $_.Exception.Message) -ForegroundColor Red
  if ($_.Exception.Message -match '403') { Write-Host 'HTTP 403 means access was refused; it may be rate limiting or a proxy/gateway rule, not necessarily an offline computer.' }
  Write-Host 'Alternative: open https://github.com/ChenZHIHAO-dev/agentus-trace/releases in your browser, download/extract the plugin ZIP and double-click Agentus Trace.cmd.'
  $global:LASTEXITCODE = 1
}
finally {
  $ErrorActionPreference = $agentusSavedPreference
  $ProgressPreference = $agentusSavedProgress
  [Net.ServicePointManager]::SecurityProtocol = $agentusSavedProtocol
  $resolvedTask = [IO.Path]::GetFullPath($taskFolder)
  $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
  if ($resolvedTask.StartsWith($tempRoot,[StringComparison]::OrdinalIgnoreCase) -and [IO.Path]::GetFileName($resolvedTask).StartsWith('agentus-setup-') -and (Test-Path -LiteralPath $resolvedTask)) { Remove-Item -LiteralPath $resolvedTask -Recurse -Force; Write-Host '[4/4] Temporary download removed. Your source folders are preserved.' }
}
