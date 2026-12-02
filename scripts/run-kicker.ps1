# Keeps the Kicker app running: starts `node server.js` and restarts it 10 seconds after it stops.
# Used by the LogonTask mode of install-service.ps1 (runs hidden in the logged-on user's session,
# so it can see a Google Drive for desktop drive such as H:). Output goes to <LogDir>\kicker.log.

param(
    [int]$Port = 0,
    [string]$LogDir = ''
)

$appDir = Split-Path -Parent $PSScriptRoot
Set-Location -Path $appDir
if (-not $LogDir) { $LogDir = Join-Path $appDir 'service\logs' }
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$log = Join-Path $LogDir 'kicker.log'
$serverJs = Join-Path $appDir 'server.js'

$env:NODE_ENV = 'production'
if ($Port -gt 0) { $env:PORT = "$Port" }

function Write-Log($text) { Add-Content -Path $log -Value "$(Get-Date -Format s) [run-kicker] $text" }

while ($true) {
    # Keep the log small: roll it over at 5 MB, keep one old copy.
    if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) {
        Move-Item -Force $log "$log.old"
    }
    Write-Log "starting node $serverJs"
    # cmd handles the redirection so node's stderr is logged as plain text.
    cmd.exe /d /c "node `"$serverJs`" >> `"$log`" 2>&1"
    Write-Log "node exited with code $LASTEXITCODE; restarting in 10 s"
    Start-Sleep -Seconds 10
}
