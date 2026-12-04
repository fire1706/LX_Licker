// How phones can reach this app: the office network (Wi-Fi/cable), the PC's own
// Windows "Mobile hotspot", or a public link (tunnel, set on the admin page).
// Shared by server.js (startup QR code) and /api/connect.
const os = require('os');
const { execFile } = require('child_process');

const VIRTUAL = /vethernet|wsl|hyper-v|virtual|vmware|vbox|docker|loopback|bluetooth|npcap|zerotier/i;
const PREFERRED = /wi-?fi|wlan|wireless|ethernet|^en|^eth/i;
// Windows Mobile hotspot: a "Local Area Connection* N" adapter, address 192.168.137.1 by default.
const HOTSPOT_NAME = /^local area connection\*/i;
const HOTSPOT_ADDRESS = /^192\.168\.137\./;

const isPrivate = ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

function interfaces() {
  const found = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || a.address.startsWith('169.254.')) continue;
      found.push({ name, address: a.address });
    }
  }
  return found;
}

const isHotspot = i => HOTSPOT_NAME.test(i.name) || HOTSPOT_ADDRESS.test(i.address);

/** Address of this PC on its own Windows Mobile hotspot, when the hotspot is on. */
function hotspotUrl(port, scheme) {
  const i = interfaces().find(isHotspot);
  return i ? `${scheme}://${i.address}:${port}` : null;
}

/** Addresses on the network(s) this PC is connected to, best first (no hotspot). */
function lanUrls(port, scheme) {
  const found = interfaces().filter(i => !isHotspot(i));
  // Office networks use private ranges (10.x, 172.16-31.x, 192.168.x). 100.64-127.x is
  // used by VPNs (company VPN, Tailscale…), which phones on the Wi-Fi usually can't reach.
  const rank = i => {
    if (VIRTUAL.test(i.name)) return 9;
    let r = isPrivate(i.address) ? 0 : 4;
    if (!PREFERRED.test(i.name)) r += 1;
    if (/^wi-?fi|wlan|wireless/i.test(i.name)) r -= 0.5; // phones are on the Wi-Fi
    return r;
  };
  found.sort((a, b) => rank(a) - rank(b));
  const urls = found.filter(i => rank(i) < 9).map(i => `${scheme}://${i.address}:${port}`);
  // The PC name works on many office networks too (not always on phones).
  urls.push(`${scheme}://${os.hostname().toLowerCase()}:${port}`);
  return [...new Set(urls)];
}

function currentScheme() {
  return process.env.HTTPS_PFX || (process.env.HTTPS_CERT && process.env.HTTPS_KEY) ? 'https' : 'http';
}

// Name, password and state of the Windows Mobile hotspot, read through Windows'
// own API (no admin rights needed). Cached: PowerShell takes about a second.
const HOTSPOT_PS = `
$ErrorActionPreference = 'Stop'
try {
  $p = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetInternetConnectionProfile()
  if (-not $p) { '{"supported":false,"reason":"no internet connection"}'; exit }
  $m = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::CreateFromConnectionProfile($p)
  $c = $m.GetCurrentAccessPointConfiguration()
  [pscustomobject]@{ supported = $true; ssid = $c.Ssid; passphrase = $c.Passphrase; state = [string]$m.TetheringOperationalState; clients = $m.ClientCount; max = $m.MaxClientCount } | ConvertTo-Json -Compress
} catch { [pscustomobject]@{ supported = $false; reason = $_.Exception.Message } | ConvertTo-Json -Compress }
`;
let hotspotCache = { at: 0, value: null };

function hotspotInfo() {
  if (process.platform !== 'win32') return Promise.resolve({ supported: false, reason: 'not Windows' });
  if (Date.now() - hotspotCache.at < 20_000 && hotspotCache.value) return Promise.resolve(hotspotCache.value);
  return new Promise(resolve => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', HOTSPOT_PS],
      { timeout: 10_000, windowsHide: true },
      (err, stdout) => {
        let value;
        try {
          value = JSON.parse(String(stdout).trim());
        } catch {
          value = { supported: false, reason: err ? err.message : 'unreadable answer' };
        }
        hotspotCache = { at: Date.now(), value };
        resolve(value);
      }
    );
  });
}

/** Text of a QR code that joins a Wi-Fi network when scanned (iPhone and Android cameras). */
function wifiQrText(ssid, passphrase) {
  const esc = s => String(s).replace(/([\\;,:"])/g, '\\$1');
  return passphrase ? `WIFI:T:WPA;S:${esc(ssid)};P:${esc(passphrase)};;` : `WIFI:T:nopass;S:${esc(ssid)};;`;
}

module.exports = { lanUrls, hotspotUrl, hotspotInfo, wifiQrText, currentScheme };
