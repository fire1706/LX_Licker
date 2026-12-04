// Production server for the Kicker app.
// Serves HTTP by default. If a certificate is configured, serves HTTPS instead,
// which lets browsers fully install the app ("Install app" / home-screen app).
//
//   HTTPS_PFX=C:/KickerData/cert.pfx  HTTPS_PFX_PASSPHRASE=...      (Windows-style certificate)
//   or HTTPS_CERT=C:/KickerData/cert.pem  HTTPS_KEY=C:/KickerData/key.pem

const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const next = require('next');

// Load .env.local / .env the same way `next start` does.
require('@next/env').loadEnvConfig(__dirname);

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';
const app = next({ dev: false, dir: __dirname });
const handle = app.getRequestHandler();

function tlsOptions() {
  const { HTTPS_PFX, HTTPS_PFX_PASSPHRASE, HTTPS_CERT, HTTPS_KEY } = process.env;
  if (HTTPS_PFX) return { pfx: fs.readFileSync(path.resolve(HTTPS_PFX)), passphrase: HTTPS_PFX_PASSPHRASE };
  if (HTTPS_CERT && HTTPS_KEY) {
    return { cert: fs.readFileSync(path.resolve(HTTPS_CERT)), key: fs.readFileSync(path.resolve(HTTPS_KEY)) };
  }
  return null;
}

// Ask our own /api/connect how phones can reach the app (office Wi-Fi, PC hotspot,
// public link) and print the QR code of the default one in this window.
function fetchConnectInfo(scheme) {
  const client = scheme === 'https' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.get(
      { host: '127.0.0.1', port, path: '/api/connect', rejectUnauthorized: false, timeout: 20_000 },
      res => {
        let body = '';
        res.on('data', chunk => (body += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

async function printConnectQr(scheme) {
  const QRCode = require('qrcode');
  const info = await fetchConnectInfo(scheme);
  const { wifi, hotspot, public: pub } = info.modes;
  const def = info.defaultEntry;
  if (!def) return;
  const titles = {
    public: 'Scan to open the app (works from any network):',
    hotspot: `Join the Wi-Fi "${hotspot.ssid}" (password ${hotspot.passphrase}), then scan to open the app:`,
    wifi: 'Scan with a phone on the same network as this PC to open the app:',
  };
  console.log(`\n${titles[info.defaultMode]}\n`);
  console.log(await QRCode.toString(def.url, { type: 'terminal', small: true, errorCorrectionLevel: 'M' }));
  console.log(`   ${def.url}\n`);
  console.log('All ways to connect:');
  console.log(`   From anywhere (public link): ${pub.entry ? pub.entry.url : 'not set up (Admin > Settings > Public link)'}`);
  console.log(
    `   PC hotspot:                  ${
      hotspot.entry ? `${hotspot.entry.url}  (Wi-Fi "${hotspot.ssid}")` : hotspot.supported ? 'off' : 'not available'
    }`
  );
  console.log(`   Office Wi-Fi / network:      ${wifi.entries.map(e => e.url).join('  ') || 'none'}`);
  console.log(`\nAll QR codes are on the "Connect a phone" page: ${def.url}/connect\n`);
}

// HOTSPOT_AUTOSTART=true turns on Windows' Mobile hotspot when the app starts.
function startHotspot() {
  if (process.platform !== 'win32' || !/^(1|true|yes|on)$/i.test(process.env.HOTSPOT_AUTOSTART || '')) {
    return Promise.resolve();
  }
  const ps = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
$p = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetInternetConnectionProfile()
$m = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::CreateFromConnectionProfile($p)
if ($m.TetheringOperationalState -eq 'On') { 'already on'; exit }
$t = $asTask.MakeGenericMethod([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]).Invoke($null, @($m.StartTetheringAsync()))
$t.Wait(20000) | Out-Null
"$($t.Result.Status) $($t.Result.AdditionalErrorMessage)"
`;
  return new Promise(resolve => {
    require('child_process').execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { timeout: 30_000, windowsHide: true },
      (err, stdout, stderr) => {
        const out = String(stdout).trim();
        if (err || !/^(Success|already on)/.test(out)) {
          console.warn(`Could not turn on the PC hotspot: ${(out || String(stderr) || (err && err.message) || '').trim()}`);
        } else {
          console.log(`PC hotspot: ${out === 'already on' ? 'already on' : 'turned on'}.`);
          // Its network adapter needs a few seconds to get its address.
          if (out !== 'already on') return setTimeout(resolve, 6000);
        }
        resolve();
      }
    );
  });
}

app.prepare().then(() => {
  const tls = tlsOptions();
  const server = tls
    ? https.createServer(tls, (req, res) => handle(req, res))
    : http.createServer((req, res) => handle(req, res));
  server.listen(port, host, async () => {
    console.log(`> Kicker app ready on ${tls ? 'https' : 'http'}://${host}:${port}`);
    try {
      await startHotspot();
      await printConnectQr(tls ? 'https' : 'http');
    } catch (err) {
      console.warn('Could not print the QR code:', err.message);
    }
  });
});
