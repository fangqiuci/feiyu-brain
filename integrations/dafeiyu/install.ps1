# 大肥鱼 · 一键旁挂 feiyu-brain（Windows）
#
#   powershell -ExecutionPolicy Bypass -File install.ps1
#   powershell -ExecutionPolicy Bypass -File install.ps1 -Profile "D:\dafeiyu\data\profiles\work"
#   powershell -ExecutionPolicy Bypass -File install.ps1 -Remove
#
# 找不到 node 时会尝试大肥鱼自带的运行时。

param(
  [string]$Profile = "",
  [string]$AppRoot = "",
  [switch]$Remove
)

$ErrorActionPreference = "Stop"
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
if ($AppRoot -eq "") { $AppRoot = $Here }
if ($Profile -eq "") { $Profile = Join-Path $AppRoot "data\profiles\work" }

function Find-Node {
  $candidates = @(
    "node",
    (Join-Path $AppRoot "resources\runtime\bin\node.exe"),
    (Join-Path $AppRoot "resources\runtime\node.exe"),
    (Join-Path $AppRoot "resources\runtime\primary-runtime\dependencies\node\bin\node.exe"),
    (Join-Path $AppRoot "resources\dsh\node_modules\@deepseek-ai\dsh\node_modules\.bin\node.exe")
  )
  foreach ($c in $candidates) {
    try {
      $cmd = Get-Command $c -ErrorAction Stop
      return $cmd.Source
    } catch { }
  }
  return $null
}

$node = Find-Node
if (-not $node) {
  Write-Host "✘ 没找到 node。装一个 Node.js >=20，或用参数指定大肥鱼运行时：" -ForegroundColor Red
  Write-Host "   install.ps1 -AppRoot `"D:\dafeiyu`""
  exit 1
}

$argsList = @((Join-Path $Here "install.mjs"), "--profile", $Profile, "--app", $AppRoot)
if ($Remove) { $argsList += "--remove" }

& $node @argsList
exit $LASTEXITCODE
