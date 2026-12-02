# Lets phones and other PCs on the same network reach the Kicker app (Windows firewall).
# Usage: right-click > Run with PowerShell, or: powershell -ExecutionPolicy Bypass -File allow-phones.ps1
# Asks for administrator rights (needed to change the firewall).

param([int]$Port = 0)

if ($Port -eq 0) { $Port = if ($env:PORT) { [int]$env:PORT } else { 3000 } }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host 'Asking for administrator rights to change the firewall...' -ForegroundColor Cyan
    Start-Process powershell -Verb RunAs -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Port', $Port)
    exit 0
}

Write-Host ''
Write-Host 'Network(s) of this PC:' -ForegroundColor Cyan
Get-NetConnectionProfile | ForEach-Object {
    Write-Host ("   {0} ({1}): {2}" -f $_.Name, $_.InterfaceAlias, $_.NetworkCategory)
}

# 1. Clicking "Cancel" on Windows' "allow Node.js?" prompt creates rules that BLOCK node.exe.
#    A block rule wins over any allow rule, so remove them.
$blocked = Get-NetFirewallRule -Direction Inbound -Action Block -ErrorAction SilentlyContinue |
    Where-Object { ($_ | Get-NetFirewallApplicationFilter).Program -like '*node.exe' }
if ($blocked) {
    $blocked | ForEach-Object { Write-Host "   Removing block rule: $($_.DisplayName) ($($_.Profile))" -ForegroundColor Yellow }
    $blocked | Remove-NetFirewallRule
} else {
    Write-Host '   No rule blocking Node.js.'
}

# 2. Allow the app's port from the local network, whatever the network type
#    (office Wi-Fi is often classified as "Public"). Only from private (company) addresses,
#    which also covers phones on a Wi-Fi subnet different from this PC's cable network.
Get-NetFirewallRule -DisplayName 'Kicker app' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName 'Kicker app' -Direction Inbound -Protocol TCP -LocalPort $Port `
    -RemoteAddress @('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16') -Action Allow -Profile Any | Out-Null
Write-Host "   Allowed: TCP port $Port from company/private addresses (rule 'Kicker app')." -ForegroundColor Green

Write-Host ''
Write-Host 'Done. Try the QR code on the phone again (no need to restart the app).' -ForegroundColor Green
Write-Host 'Still unreachable? The phone must use the same Wi-Fi as this PC (not a guest Wi-Fi or'
Write-Host 'mobile data). Some office Wi-Fi networks block devices from talking to each other:'
Write-Host 'then ask IT to allow it, or plug this PC into the network the phones use.'
Write-Host ''
Read-Host 'Press Enter to close'
