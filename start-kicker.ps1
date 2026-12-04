# Starts the Kicker app on this Windows PC so phones and PCs on the same network can use it.
# Usage: double-click start-kicker.bat (or run: powershell -ExecutionPolicy Bypass -File start-kicker.ps1)

$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot
$port = if ($env:PORT) { $env:PORT } else { 3000 }
$envText = if (Test-Path ".env.local") { Get-Content ".env.local" -Raw } else { "" }
$scheme = if ($envText -match "(?m)^HTTPS_(PFX|CERT)=\S"){ "https" } else { "http" }

# If install-service.ps1 set the app up to run automatically, it is already running.
$service = Get-Service -Name 'LXKicker' -ErrorAction SilentlyContinue
$task = Get-ScheduledTask -TaskName 'LXKicker' -ErrorAction SilentlyContinue
if (($service -and $service.Status -eq 'Running') -or ($task -and $task.State -eq 'Running')) {
    $how = if ($service -and $service.Status -eq 'Running') { 'Windows service (services.msc)' } else { 'logon task (Task Scheduler)' }
    Write-Host "Kicker is already running as the 'LXKicker' $how." -ForegroundColor Green
    Write-Host 'Remove it with uninstall-service.ps1 if you want to start it by hand.'
    exit 0
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host 'Node.js is not installed. Install the LTS version from https://nodejs.org and run this again.' -ForegroundColor Red
    exit 1
}

if (-not (Test-Path 'node_modules\better-sqlite3\build\Release\better_sqlite3.node')) {
    Write-Host 'Installing dependencies (first run)...' -ForegroundColor Cyan
    npm install
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

# Rebuild when there is no build yet, or the source changed since the last build.
$buildId = '.next\BUILD_ID'
$needsBuild = -not (Test-Path $buildId)
if (-not $needsBuild) {
    $builtAt = (Get-Item $buildId).LastWriteTime
    $newer = Get-ChildItem -Path 'src', 'public' -Recurse -File |
        Where-Object { $_.LastWriteTime -gt $builtAt } | Select-Object -First 1
    $needsBuild = [bool]$newer
}
if ($needsBuild) {
    Write-Host 'Building the app...' -ForegroundColor Cyan
    npm run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host ''
Write-Host 'Kicker app is starting. The QR code and addresses for phones appear below in a moment.' -ForegroundColor Green
Write-Host "On this PC: $($scheme)://localhost:$port"
Write-Host 'Keep this window open. Close it (or press Ctrl+C) to stop the app.'
Write-Host ''

# Phones can't connect when the firewall blocks Node.js or the app's port isn't allowed.
try {
    $kickerRule = Get-NetFirewallRule -DisplayName 'Kicker app' -Enabled True -Action Allow -ErrorAction SilentlyContinue
    $nodeBlocked = Get-NetFirewallRule -Direction Inbound -Action Block -Enabled True -ErrorAction SilentlyContinue |
        Where-Object { ($_ | Get-NetFirewallApplicationFilter).Program -like '*node.exe' }
    if ($nodeBlocked -or -not $kickerRule) {
        $why = if ($nodeBlocked) { 'the Windows firewall blocks Node.js' } else { 'the firewall rule for the app is missing' }
        Write-Host "Phones may not be able to connect: $why." -ForegroundColor Yellow
        Write-Host 'Fix it once: double-click allow-phones.bat (asks for admin rights).' -ForegroundColor Yellow
        Write-Host ''
    }
} catch { }

$env:PORT = $port
node server.js
