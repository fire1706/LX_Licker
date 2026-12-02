import { NextResponse } from 'next/server';
import { matchesCsv, parseFormat, playersCsv } from '@/lib/exportCsv';

export const dynamic = 'force-dynamic';

// GET /api/export/players?format=excel|excel-semicolon|sheets
// GET /api/export/matches?format=...
// Public on purpose: everyone can already see this data in the app.
export async function GET(request: Request, { params }: { params: { kind: string } }) {
  const kind = params.kind.replace(/\.csv$/, '');
  if (kind !== 'players' && kind !== 'matches') {
    return NextResponse.json({ error: 'Unknown export. Use players or matches.' }, { status: 404 });
  }
  try {
    const url = new URL(request.url);
    const format = parseFormat(url.searchParams.get('format'));
    const csv = kind === 'players' ? playersCsv(format) : matchesCsv(format);
    const day = new Date().toISOString().slice(0, 10);
    const filename = `kicker-${kind}-${day}.csv`;
    // ?inline=1 serves it as text (for Google Sheets =IMPORTDATA)
    const inline = url.searchParams.get('inline') === '1';
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
