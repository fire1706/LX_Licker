# Connects this PC to a Cloudflare Tunnel, so the Kicker app gets a public link
# (e.g. https://kicker.yourcompany.com) that works from any network. See README > "Public link".
#
# Usage (PowerShell; asks for administrator rights):
#   powershell -ExecutionPolicy Bypass -File .\setup-public-link.ps1 -Token <token from the Cloudflare dashboard>
#   powershell -ExecutionPolicy Bypass -File .\setup-public-link.ps1 -Remove
#
# The tunnel runs as a Windows service ("Cloudflared"): it starts with the PC and
# keeps running when nobody is logged in. It only connects outwards, so nothing
# has to be opened on the office network or firewall.

param(
    [string]$Token = '',
    [switch]$Remove
)

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host 'Asking for administrator rights to install the tunnel service...' -ForegroundColor Cyan
    $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"")
    if ($Remove) { $argList += '-Remove' } else { $argList += @('-Token', $Token) }
    Start-Process powershell -Verb RunAs -ArgumentList $argList
    exit 0
}

function Find-Cloudflared {
    $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($p in @("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe")) {
        if (Test-Path $p) { return $p }
    }
    return $null
}

function Exit-WithPause([int]$code) {
    Write-Host ''
    Read-Host 'Press Enter to close'
    exit $code
}

$exe = Find-Cloudflared

if ($Remove) {
    if (-not $exe) { Write-Host 'cloudflared is not installed: nothing to remove.'; Exit-WithPause 0 }
    & $exe service uninstall
    Write-Host 'Tunnel service removed. Clear Admin > Settings > Public link in the app.' -ForegroundColor Green
    Exit-WithPause 0
}

if (-not $Token) {
    Write-Host 'Missing -Token. Create the tunnel on https://one.dash.cloudflare.com (Networks > Tunnels),' -ForegroundColor Yellow
    Write-Host 'choose Windows, and copy the long token from the command it shows. See README > "Public link".'
    Exit-WithPause 1
}
# The dashboard shows a whole command; keep only the token if it was pasted as is.
$Token = ($Token -split '\s+' | Where-Object { $_ -match '^ey' } | Select-Object -First 1)
if (-not $Token) { Write-Host 'That does not look like a tunnel token (it starts with "ey").' -ForegroundColor Red; Exit-WithPause 1 }

if (-not $exe) {
    Write-Host 'Installing cloudflared (Cloudflare''s official tunnel program) with winget...' -ForegroundColor Cyan
    winget install --id Cloudflare.cloudflared --exact --accept-source-agreements --accept-package-agreements
    $exe = Find-Cloudflared
    if (-not $exe) {
        Write-Host 'cloudflared could not be installed. Install it from' -ForegroundColor Red
        Write-Host 'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/ and run this again.'
        Exit-WithPause 1
    }
}

if (Get-Service -Name 'Cloudflared' -ErrorAction SilentlyContinue) {
    Write-Host 'Replacing the existing tunnel service...' -ForegroundColor Cyan
    & $exe service uninstall | Out-Null
}
& $exe service install $Token
if ($LASTEXITCODE -ne 0) { Write-Host 'Installing the tunnel service failed (see above).' -ForegroundColor Red; Exit-WithPause 1 }

Start-Sleep -Seconds 3
$svc = Get-Service -Name 'Cloudflared' -ErrorAction SilentlyContinue
Write-Host ''
Write-Host "Tunnel service: $(if ($svc) { $svc.Status } else { 'not found' })" -ForegroundColor Green
Write-Host 'Next: in the Kicker app, Admin > Settings > Public link = the address of the tunnel'
Write-Host '(for example https://kicker.yourcompany.com). The QR codes then show it.'
Exit-WithPause 0
