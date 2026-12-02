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

// Print a QR code phones can scan to open the app (same Wi-Fi/network as this PC).
async function printConnectQr(scheme) {
  const QRCode = require('qrcode');
  const { lanUrls } = require('./lan-urls');
  const urls = lanUrls(port, scheme);
  if (urls.length === 0) return;
  const qr = await QRCode.toString(urls[0], { type: 'terminal', small: true, errorCorrectionLevel: 'M' });
  console.log('\nScan with a phone on the office network to open the app:\n');
  console.log(qr);
  console.log(`   ${urls[0]}`);
  for (const u of urls.slice(1)) console.log(`   also: ${u}`);
  console.log(`\nThe QR code is also on the "Connect a phone" page: ${urls[0]}/connect\n`);
}

app.prepare().then(() => {
  const tls = tlsOptions();
  const server = tls
    ? https.createServer(tls, (req, res) => handle(req, res))
    : http.createServer((req, res) => handle(req, res));
  server.listen(port, host, async () => {
    console.log(`> Kicker app ready on ${tls ? 'https' : 'http'}://${host}:${port}`);
    try {
      await printConnectQr(tls ? 'https' : 'http');
    } catch (err) {
      console.warn('Could not print the QR code:', err.message);
    }
  });
});
