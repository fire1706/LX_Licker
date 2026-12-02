# Makes the Kicker app start automatically and restart itself after a crash.
#
#     powershell -ExecutionPolicy Bypass -File .\install-service.ps1
#
# Two ways to run it (-Mode):
#   Service    A real Windows service (runs as Local System, starts at boot, before anyone logs in).
#              Needs an administrator PowerShell. It CANNOT see a Google Drive for desktop drive
#              letter (e.g. H:), because that drive only exists inside the signed-in user's session -
#              not even a service running under the same user account sees it.
#   LogonTask  A scheduled task that starts the app hidden when you log on to Windows, in your own
#              session, so it can write backups to the Drive letter. Restarts the app if it stops.
#              Runs only while you are logged on (lock the screen, don't sign out). No admin needed.
#   Auto       (default) LogonTask when BACKUP_DIR is on a drive that is not a fixed local disk
#              (a Google Drive streaming drive), otherwise Service.
#
# Options:
#     -Mode Auto|Service|LogonTask
#     -Port 3000              port to serve on (default: PORT from .env.local, else 3000)
#     -Name LXKicker          Windows service / scheduled task name
#     -DryRun                 prepare and validate everything, but do not build, install or start
#
# Running it again updates an existing installation (rebuilds the app and reinstalls).
# Remove it with uninstall-service.ps1.
#
# Service mode is hosted by WinSW (Windows Service Wrapper), a small open-source service host.
# Its winsw.exe is taken from the "node-windows" npm package via `npm pack`, so there is nothing to
# download by hand. Files go to .\service\ (git-ignored), logs to .\service\logs\.

[CmdletBinding()]
param(
    [ValidateSet('Auto', 'Service', 'LogonTask')]
    [string]$Mode = 'Auto',
    [int]$Port = 0,
    [Alias('ServiceName')]
    [string]$Name = 'LXKicker',
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

$NodeWindowsVersion = '1.0.0-beta.8'   # npm package that ships winsw.exe (WinSW 1.17)
$appDir = $PSScriptRoot
$serviceDir = Join-Path $appDir 'service'
$exePath = Join-Path $serviceDir "$Name.exe"
$xmlPath = Join-Path $serviceDir "$Name.xml"
$logDir = Join-Path $serviceDir 'logs'
$runner = Join-Path $appDir 'scripts\run-kicker.ps1'

function Write-Step($text) { Write-Host "==> $text" -ForegroundColor Cyan }

# --- Checks --------------------------------------------------------------------------------------
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    Write-Host 'Node.js is not installed. Install the LTS version from https://nodejs.org and run this again.' -ForegroundColor Red
    exit 1
}
$nodeExe = $node.Source

$envText = if (Test-Path '.env.local') { Get-Content '.env.local' -Raw } else { '' }
function Get-EnvValue($key) {
    if ($envText -match "(?m)^\s*$key\s*=\s*(.*?)\s*$") { return $Matches[1].Trim('"', "'") }
    return $null
}
if ($Port -le 0) {
    $fromEnv = Get-EnvValue 'PORT'
    $Port = if ($fromEnv) { [int]$fromEnv } else { 3000 }
}
$scheme = if ($envText -match '(?m)^HTTPS_(PFX|CERT)=\S') { 'https' } else { 'http' }
if (-not (Test-Path '.env.local')) {
    Write-Host 'Warning: .env.local not found. The app will use the defaults (database in .\data).' -ForegroundColor Yellow
}

# Is BACKUP_DIR on a drive that only exists in the user's session (Google Drive for desktop)?
$backupDir = Get-EnvValue 'BACKUP_DIR'
$sessionDrive = $null
if ($backupDir -match '^([A-Za-z]):') {
    $letter = $Matches[1].ToUpper()
    $disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='${letter}:'" -ErrorAction SilentlyContinue
    if (-not $disk -or $disk.DriveType -ne 3) { $sessionDrive = "${letter}:" }
}

if ($Mode -eq 'Auto') {
    $Mode = if ($sessionDrive) { 'LogonTask' } else { 'Service' }
    $why = if ($sessionDrive) { "BACKUP_DIR is on $sessionDrive (not a fixed local disk, e.g. Google Drive)" } else { 'BACKUP_DIR is on a local disk or not set' }
    Write-Step "Mode: $Mode ($why)"
} else {
    Write-Step "Mode: $Mode"
}

if ($Mode -eq 'Service' -and $sessionDrive) {
    Write-Host ''
    Write-Host "Warning: BACKUP_DIR is on $sessionDrive, which a Windows service cannot see (it only exists in your" -ForegroundColor Yellow
    Write-Host '  own logon session, e.g. a Google Drive for desktop drive). Backups will fail. Either:' -ForegroundColor Yellow
    Write-Host '   - use -Mode LogonTask, or' -ForegroundColor Yellow
    Write-Host '   - set Google Drive for desktop to "Mirror files" and point BACKUP_DIR to the mirrored folder' -ForegroundColor Yellow
    Write-Host '     on C: (e.g. C:/Users/<you>/My Drive/Kicker).' -ForegroundColor Yellow
    Write-Host '  The admin page and /api/health report it when the backup folder is unreachable.' -ForegroundColor Yellow
    Write-Host ''
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if ($Mode -eq 'Service' -and -not $isAdmin -and -not $DryRun) {
    Write-Host 'Service mode needs an administrator PowerShell (right-click PowerShell > Run as administrator).' -ForegroundColor Red
    exit 1
}

New-Item -ItemType Directory -Force -Path $serviceDir, $logDir | Out-Null

# --- Service mode: get winsw.exe from npm --------------------------------------------------------
if ($Mode -eq 'Service') {
    $winswCache = Join-Path $serviceDir 'winsw.exe'
    if (-not (Test-Path $winswCache)) {
        Write-Step "Fetching WinSW from the node-windows@$NodeWindowsVersion npm package"
        $tmp = Join-Path ([IO.Path]::GetTempPath()) ("kicker-winsw-" + [guid]::NewGuid())
        New-Item -ItemType Directory -Path $tmp | Out-Null
        Push-Location $tmp
        try {
            $tgz = (npm pack "node-windows@$NodeWindowsVersion" --silent) | Select-Object -Last 1
            if ($LASTEXITCODE -ne 0 -or -not $tgz) { throw 'npm pack node-windows failed' }
            tar -xzf $tgz package/bin/winsw/winsw.exe
            if ($LASTEXITCODE -ne 0) { throw 'Could not extract winsw.exe' }
            Copy-Item (Join-Path $tmp 'package\bin\winsw\winsw.exe') $winswCache
        } finally {
            Pop-Location
            Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
        }
    }
    Write-Step "WinSW $((Get-Item $winswCache).VersionInfo.FileVersion) ready"
}

# --- Stop what is running, install dependencies, build --------------------------------------------
$existingService = Get-Service -Name $Name -ErrorAction SilentlyContinue
$existingTask = Get-ScheduledTask -TaskName $Name -ErrorAction SilentlyContinue
if (-not $DryRun) {
    if ($existingService -and $existingService.Status -ne 'Stopped') {
        if (-not $isAdmin) { Write-Host "The '$Name' service is running; stopping it needs an administrator PowerShell." -ForegroundColor Red; exit 1 }
        Write-Step "Stopping the running $Name service"
        Stop-Service -Name $Name -Force
    }
    if ($existingTask -and $existingTask.State -eq 'Running') {
        Write-Step "Stopping the running $Name task"
        Stop-ScheduledTask -TaskName $Name
        # The task runs a PowerShell loop around node; make sure node is gone too.
        $serverJs = Join-Path $appDir 'server.js'
        Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
            Where-Object { $_.CommandLine -and $_.CommandLine.Contains($serverJs) } |
            ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    }
    if (-not (Test-Path 'node_modules\better-sqlite3\build\Release\better_sqlite3.node')) {
        Write-Step 'Installing dependencies'
        npm install
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
    Write-Step 'Building the app (npm run build)'
    npm run build
    if ($LASTEXITCODE -ne 0) { Write-Host 'Build failed; nothing installed.' -ForegroundColor Red; exit $LASTEXITCODE }
} else {
    Write-Step 'DryRun: skipping npm install / npm run build'
}

# --- Install --------------------------------------------------------------------------------------
if ($Mode -eq 'Service') {
    function Esc($s) { [Security.SecurityElement]::Escape([string]$s) }
    $xml = @"
<service>
  <id>$(Esc $Name)</id>
  <name>LX Kicker</name>
  <description>LX Kicker foosball tracker (Next.js on port $Port). Installed from $(Esc $appDir).</description>
  <executable>$(Esc $nodeExe)</executable>
  <arguments>"$(Esc (Join-Path $appDir 'server.js'))"</arguments>
  <workingdirectory>$(Esc $appDir)</workingdirectory>
  <env name="NODE_ENV" value="production"/>
  <env name="PORT" value="$Port"/>
  <startmode>Automatic</startmode>
  <onfailure action="restart" delay="10 sec"/>
  <onfailure action="restart" delay="30 sec"/>
  <onfailure action="restart" delay="60 sec"/>
  <resetfailure>1 hour</resetfailure>
  <stoptimeout>15 sec</stoptimeout>
  <logpath>$(Esc $logDir)</logpath>
  <log mode="roll-by-size">
    <sizeThreshold>5120</sizeThreshold>
    <keepFiles>5</keepFiles>
  </log>
</service>
"@
    [xml]$null = $xml   # throws if the XML is malformed
    Set-Content -Path $xmlPath -Value $xml -Encoding UTF8
    Copy-Item (Join-Path $serviceDir 'winsw.exe') $exePath -Force
    Write-Step "Service definition written to $xmlPath"

    if ($DryRun) {
        Write-Host "DryRun complete. Nothing was installed. Generated: $exePath, $xmlPath" -ForegroundColor Green
        exit 0
    }
    if ($existingTask) {
        Write-Step "Removing the $Name logon task (switching to service mode)"
        Unregister-ScheduledTask -TaskName $Name -Confirm:$false
    }
    if ($existingService) {
        Write-Step "Removing the previous $Name service"
        & $exePath uninstall | Out-Host
        Start-Sleep -Seconds 2
    }
    Write-Step "Installing the $Name service"
    & $exePath install | Out-Host
    if ($LASTEXITCODE -ne 0) { Write-Host 'Service install failed.' -ForegroundColor Red; exit 1 }
    # Delayed automatic start: Windows starts it shortly after boot, once networking is up.
    sc.exe config $Name start= delayed-auto | Out-Null
    Write-Step 'Starting the service'
    Start-Service -Name $Name
} else {
    # LogonTask: hidden PowerShell loop (scripts\run-kicker.ps1) in the user's own session.
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $psArgs = "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$runner`" -Port $Port -LogDir `"$logDir`""
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $psArgs -WorkingDirectory $appDir
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
    $trigger.Delay = 'PT30S'   # give Google Drive for desktop time to mount its drive
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
        -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $task = New-ScheduledTask -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
        -Description "LX Kicker foosball tracker on port $Port (runs while $user is logged on). Installed from $appDir."

    if ($DryRun) {
        Write-Host ''
        Write-Host 'DryRun complete. Nothing was installed. The task would run:' -ForegroundColor Green
        Write-Host "   powershell.exe $psArgs"
        Write-Host "   as $user, at logon (+30 s), restart every minute on failure"
        exit 0
    }
    if ($existingService) {
        if (-not $isAdmin) {
            Write-Host "A '$Name' Windows service is installed. Remove it first with uninstall-service.ps1 (as administrator)." -ForegroundColor Red
            exit 1
        }
        Write-Step "Removing the $Name service (switching to logon task mode)"
        if (Test-Path $exePath) { & $exePath uninstall | Out-Host } else { sc.exe delete $Name | Out-Host }
    }
    Register-ScheduledTask -TaskName $Name -InputObject $task -Force | Out-Null
    Write-Step "Registered scheduled task '$Name' (starts at logon of $user)"
    Start-ScheduledTask -TaskName $Name
}

# --- Health check --------------------------------------------------------------------------------
Write-Step "Waiting for $($scheme)://localhost:$Port/api/health"
if ($scheme -eq 'https') {
    # The office certificate may be self-signed; only for this local health check.
    [System.Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }
}
$h = $null
for ($i = 0; $i -lt 60; $i++) {
    try {
        $h = Invoke-RestMethod -Uri "$($scheme)://localhost:$Port/api/health" -TimeoutSec 5
        if ($h.status -ne 'error') { break }
    } catch { $h = $null }
    Start-Sleep -Seconds 2
}
if ($h -and $h.status -ne 'error') {
    Write-Host ''
    Write-Host "LX Kicker is running ($Mode '$Name', version $($h.version), $($h.db.matches) matches)." -ForegroundColor Green
    Write-Host "   Open $($scheme)://$($env:COMPUTERNAME):$Port from the office network."
    Write-Host "   Logs: $logDir"
    if ($Mode -eq 'Service') {
        Write-Host "   Manage: services.msc, or Restart-Service $Name / Stop-Service $Name"
    } else {
        Write-Host "   Manage: Task Scheduler (taskschd.msc), or Start-ScheduledTask $Name / Stop-ScheduledTask $Name"
    }
    if ($h.backup.configured -and -not $h.backup.reachable) {
        Write-Host "   Warning: backup folder unreachable: $($h.backup.error)" -ForegroundColor Yellow
    } elseif ($h.status -eq 'degraded') {
        Write-Host '   Warning: backups look out of date; check the admin page.' -ForegroundColor Yellow
    }
} else {
    Write-Host "Installed, but /api/health did not answer within 2 minutes. Check $logDir." -ForegroundColor Yellow
    exit 1
}
