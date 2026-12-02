# Stops and removes what install-service.ps1 installed: the LX Kicker Windows service and/or the
# logon scheduled task. The database, backups and the app itself are not touched.
#
#     powershell -ExecutionPolicy Bypass -File .\uninstall-service.ps1
# Removing the Windows service needs an administrator PowerShell; removing the logon task does not.
# Options:
#     -Name LXKicker   service / task name
#     -RemoveFiles     also delete .\service\ (WinSW files and logs)

[CmdletBinding()]
param(
    [Alias('ServiceName')]
    [string]$Name = 'LXKicker',
    [switch]$RemoveFiles
)

$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

$serviceDir = Join-Path $PSScriptRoot 'service'
$exePath = Join-Path $serviceDir "$Name.exe"
$serverJs = Join-Path $PSScriptRoot 'server.js'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)

$svc = Get-Service -Name $Name -ErrorAction SilentlyContinue
$task = Get-ScheduledTask -TaskName $Name -ErrorAction SilentlyContinue
if (-not $svc -and -not $task) {
    Write-Host "Nothing to remove: no '$Name' service or scheduled task is installed." -ForegroundColor Yellow
}

if ($svc) {
    if (-not $isAdmin) {
        Write-Host "Removing the '$Name' Windows service needs an administrator PowerShell (right-click > Run as administrator)." -ForegroundColor Red
        exit 1
    }
    if ($svc.Status -ne 'Stopped') {
        Write-Host "Stopping service $Name..." -ForegroundColor Cyan
        Stop-Service -Name $Name -Force
        $svc.WaitForStatus('Stopped', [TimeSpan]::FromSeconds(30))
    }
    Write-Host "Removing service $Name..." -ForegroundColor Cyan
    if (Test-Path $exePath) { & $exePath uninstall | Out-Host } else { sc.exe delete $Name | Out-Host }
    if ($LASTEXITCODE -ne 0) { Write-Host 'Removing the service failed.' -ForegroundColor Red; exit 1 }
    Write-Host "The '$Name' service was removed." -ForegroundColor Green
}

if ($task) {
    Write-Host "Removing scheduled task $Name..." -ForegroundColor Cyan
    if ($task.State -eq 'Running') { Stop-ScheduledTask -TaskName $Name }
    Unregister-ScheduledTask -TaskName $Name -Confirm:$false
    # The task runs a PowerShell loop around node; stop the app it started.
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($serverJs) } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Write-Host "The '$Name' scheduled task was removed." -ForegroundColor Green
}

if ($RemoveFiles -and (Test-Path $serviceDir)) {
    Remove-Item -Recurse -Force $serviceDir
    Write-Host "Deleted $serviceDir" -ForegroundColor Green
}
if ($svc -or $task) { Write-Host 'Start the app by hand with start-kicker.bat if needed.' }
