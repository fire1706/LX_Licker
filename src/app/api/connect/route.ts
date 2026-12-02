import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
// Shared with server.js (plain CommonJS at the project root).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { lanUrls, currentScheme } = require('../../../../lan-urls.js') as {
  lanUrls: (port: number, scheme: string) => string[];
  currentScheme: () => string;
};

export const dynamic = 'force-dynamic';

// GET /api/connect?origin=<the address the browser used>
// -> addresses phones can use, each with a QR code (SVG, generated locally).
export async function GET(request: Request) {
  const port = Number(process.env.PORT) || Number(new URL(request.url).port) || 3000;
  const urls = lanUrls(port, currentScheme());

  // If someone opened this page through a network address, that one surely works: put it first.
  const origin = new URL(request.url).searchParams.get('origin');
  if (origin && /^https?:\/\/[^/]+$/.test(origin) && !/\/\/(localhost|127\.|\[::1\])/.test(origin)) {
    urls.unshift(origin);
  }

  const unique = [...new Set(urls)];
  const entries = await Promise.all(
    unique.map(async url => ({
      url,
      svg: await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }),
    }))
  );
  return NextResponse.json({ entries });
}
