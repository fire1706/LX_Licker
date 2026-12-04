import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getSetting } from '@/lib/settings';
// Shared with server.js (plain CommonJS at the project root).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const lan = require('../../../../lan-urls.js') as {
  lanUrls: (port: number, scheme: string) => string[];
  hotspotUrl: (port: number, scheme: string) => string | null;
  hotspotInfo: () => Promise<HotspotInfo>;
  wifiQrText: (ssid: string, passphrase?: string) => string;
  currentScheme: () => string;
};

interface HotspotInfo {
  supported: boolean;
  reason?: string;
  ssid?: string;
  passphrase?: string;
  state?: string;
  clients?: number;
  max?: number;
}

type ConnectMode = 'wifi' | 'hotspot' | 'public';

export const dynamic = 'force-dynamic';

const qr = (text: string) => QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
const entry = async (url: string) => ({ url, svg: await qr(url) });

// GET /api/connect?origin=<the address the browser used>
// -> the three ways phones can reach the app, each with QR codes (SVG, generated locally).
export async function GET(request: Request) {
  const reqUrl = new URL(request.url);
  const port = Number(process.env.PORT) || Number(reqUrl.port) || 3000;
  const scheme = lan.currentScheme();

  // 1. Office Wi-Fi / network. If the page was opened through a network address, that one surely works: first.
  const wifiUrls = lan.lanUrls(port, scheme);
  const origin = reqUrl.searchParams.get('origin');
  const publicUrl = (getSetting('PUBLIC_URL') || '').replace(/\/+$/, '');
  const hotspotAppUrl = lan.hotspotUrl(port, scheme);
  // Requests through a tunnel (public link) come from the internet: don't hand out the hotspot password there.
  const publicHost = publicUrl ? new URL(publicUrl).host : null;
  const viaTunnel =
    Boolean(request.headers.get('cf-connecting-ip')) ||
    (publicHost !== null && request.headers.get('host') === publicHost);
  if (
    origin &&
    /^https?:\/\/[^/]+$/.test(origin) &&
    !/\/\/(localhost|127\.|\[::1\])/.test(origin) &&
    origin !== publicUrl &&
    origin !== hotspotAppUrl
  ) {
    wifiUrls.unshift(origin);
  }
  const wifi = { available: wifiUrls.length > 0, entries: await Promise.all([...new Set(wifiUrls)].map(entry)) };

  // 2. The PC's own Windows Mobile hotspot.
  const info = await lan.hotspotInfo();
  const active = Boolean(hotspotAppUrl) || info.state === 'On';
  const showPassword = !viaTunnel && active && Boolean(info.ssid);
  const hotspot = {
    supported: info.supported,
    active,
    available: active && Boolean(hotspotAppUrl),
    ssid: info.ssid ?? null,
    passphrase: showPassword ? info.passphrase ?? null : null,
    joinSvg: showPassword && info.ssid ? await qr(lan.wifiQrText(info.ssid, info.passphrase)) : null,
    clients: info.clients ?? null,
    max: info.max ?? null,
    entry: hotspotAppUrl ? await entry(hotspotAppUrl) : null,
    reason: info.supported ? null : info.reason ?? null,
  };

  // 3. Public link (tunnel), set on the admin page.
  const pub = { available: Boolean(publicUrl), entry: publicUrl ? await entry(publicUrl) : null };

  const choice = getSetting('CONNECT_DEFAULT', 'CONNECT_DEFAULT', 'auto');
  const availableModes: Record<ConnectMode, boolean> = { public: pub.available, hotspot: hotspot.available, wifi: wifi.available };
  let defaultMode: ConnectMode =
    choice === 'public' || choice === 'hotspot' || choice === 'wifi'
      ? choice
      : pub.available
        ? 'public'
        : hotspot.available
          ? 'hotspot'
          : 'wifi';
  if (!availableModes[defaultMode]) defaultMode = pub.available ? 'public' : hotspot.available ? 'hotspot' : 'wifi';

  const defaultEntry =
    defaultMode === 'public' ? pub.entry : defaultMode === 'hotspot' ? hotspot.entry : wifi.entries[0] ?? null;

  return NextResponse.json({ defaultMode, defaultEntry, modes: { wifi, hotspot, public: pub } });
}
