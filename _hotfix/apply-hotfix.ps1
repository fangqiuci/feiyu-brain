param(
  [string]$PackagePath = ""
)

$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

$files = @(
  "lib\dsh-plugin.mjs",
  "lib\chat.mjs",
  "adapters\universal.js"
)

foreach ($rel in $files) {
  $src = Join-Path (Join-Path $here "payload") $rel
  if (-not (Test-Path $src)) {
    Write-Host "[ERROR] Missing payload: $src" -ForegroundColor Red
    exit 1
  }
}

$candidates = @()
if (-not [string]::IsNullOrWhiteSpace($PackagePath)) {
  $candidates += $PackagePath
}
$candidates += (Join-Path $env:USERPROFILE ".dsh\profiles\desktop\node_modules\feiyu-brain")
$candidates += (Join-Path $env:USERPROFILE "qq-bridge\plugins\feiyu-brain")
if (-not [string]::IsNullOrWhiteSpace($env:DSH_PROFILE_DIR)) {
  $candidates += (Join-Path $env:DSH_PROFILE_DIR "node_modules\feiyu-brain")
}
$candidates += (Join-Path (Get-Location) "node_modules\feiyu-brain")

$target = $null
foreach ($c in $candidates) {
  if ([string]::IsNullOrWhiteSpace($c)) { continue }
  $probe = Join-Path $c "lib\dsh-plugin.mjs"
  if (Test-Path $probe) {
    $target = (Resolve-Path $c).Path
    break
  }
}

if ([string]::IsNullOrWhiteSpace($target)) {
  Write-Host "[ERROR] feiyu-brain package not found." -ForegroundColor Red
  Write-Host "Use -PackagePath, for example:"
  Write-Host '  .\apply-hotfix.ps1 -PackagePath "C:\Users\you\.dsh\profiles\desktop\node_modules\feiyu-brain"'
  exit 1
}

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
foreach ($rel in $files) {
  $dest = Join-Path $target $rel
  if (-not (Test-Path $dest)) { continue }
  Copy-Item $dest "$dest.bak-$stamp"
  Copy-Item (Join-Path (Join-Path $here "payload") $rel) $dest -Force
}

$hash = (Get-FileHash (Join-Path $target "lib\dsh-plugin.mjs") -Algorithm SHA256).Hash
Write-Host ""
Write-Host "[OK] Patched" -ForegroundColor Green
Write-Host "  package: $target"
Write-Host "  backup suffix: .bak-$stamp"
Write-Host "  dsh-plugin sha256: $hash"
Write-Host ""
Write-Host "Next: fully quit and reopen DSH (or open a new session), send one message,"
Write-Host "then call feiyu_status and check the host coverage line."
