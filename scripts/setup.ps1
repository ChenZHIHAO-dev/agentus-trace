# 从本项目发布源下载预构建包，校验后在临时目录运行管理器。
$agentusSavedPreference = $ErrorActionPreference
$agentusSavedProtocol = [Net.ServicePointManager]::SecurityProtocol
$ErrorActionPreference = 'Stop'
$taskFolder = Join-Path ([IO.Path]::GetTempPath()) ('agentus-setup-' + [Guid]::NewGuid().ToString('N'))
try {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw '需要先安装Node.js 24或更新版本。' }
  $nodeMajor = [int]((& node --version).TrimStart('v').Split('.')[0])
  if ($nodeMajor -lt 24) { throw '需要Node.js 24或更新版本。' }
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $releases = Invoke-RestMethod 'https://api.github.com/repos/ChenZHIHAO-dev/agentus-trace/releases?per_page=30'
  $release = $releases | Where-Object { -not $_.draft -and $_.tag_name -match '^v[0-9]+\.[0-9]+\.[0-9]+$' } | Sort-Object { [version]$_.tag_name.Substring(1) } -Descending | Select-Object -First 1
  if (-not $release) { throw '没有可用发行版本。' }
  $version = $release.tag_name.Substring(1)
  Write-Host ('正在下载 v' + $version + $(if ($release.prerelease) {'（预发布）'} else {''}))
  New-Item -ItemType Directory -Path $taskFolder | Out-Null
  $zip = Join-Path $taskFolder 'plugin.zip'
  $base = 'https://github.com/ChenZHIHAO-dev/agentus-trace/releases/download/' + $release.tag_name + '/agentus-trace-' + $version
  Invoke-WebRequest ($base + '.zip') -OutFile $zip -UseBasicParsing
  $checksum = (Invoke-WebRequest ($base + '.sha256') -UseBasicParsing).Content
  $expected = ($checksum -split '\s+')[0]
  if ($expected -notmatch '^[0-9a-fA-F]{64}$' -or (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ine $expected) { throw 'SHA256校验失败，未执行安装程序。' }
  Expand-Archive -LiteralPath $zip -DestinationPath $taskFolder
  $manager = Join-Path $taskFolder ('agentus-trace-' + $version + '/dist/manage.mjs')
  if (-not (Test-Path -LiteralPath $manager)) { throw '发行版本尚不包含统一管理器，请等待0.1.9或更新版本。' }
  & node $manager
  if ($LASTEXITCODE -ne 0) { throw '管理操作未完成，请查看上方提示。' }
} catch { Write-Host ('❌ ' + $_.Exception.Message) -ForegroundColor Red; $global:LASTEXITCODE = 1 }
finally {
  $ErrorActionPreference = $agentusSavedPreference
  [Net.ServicePointManager]::SecurityProtocol = $agentusSavedProtocol
  $resolvedTask = [IO.Path]::GetFullPath($taskFolder)
  $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
  if ($resolvedTask.StartsWith($tempRoot,[StringComparison]::OrdinalIgnoreCase) -and [IO.Path]::GetFileName($resolvedTask).StartsWith('agentus-setup-') -and (Test-Path -LiteralPath $resolvedTask)) { Remove-Item -LiteralPath $resolvedTask -Recurse -Force }
}
