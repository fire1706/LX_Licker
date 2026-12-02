// Addresses at which phones and other PCs on the network can reach this app.
// Shared by server.js (printed with a QR code at startup) and /api/connect.
const os = require('os');

const VIRTUAL = /vethernet|wsl|hyper-v|virtual|vmware|vbox|docker|loopback|bluetooth|npcap|zerotier/i;
const PREFERRED = /wi-?fi|wlan|wireless|ethernet|^en|^eth/i;

function lanUrls(port, scheme) {
  const found = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || a.address.startsWith('169.254.')) continue;
      found.push({ name, address: a.address });
    }
  }
  // Office networks use private ranges (10.x, 172.16-31.x, 192.168.x). 100.64-127.x is
  // used by VPNs (company VPN, Tailscale…), which phones on the Wi-Fi usually can't reach.
  const isPrivate = ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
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

module.exports = { lanUrls, currentScheme };
