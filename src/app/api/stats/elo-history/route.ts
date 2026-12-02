import { NextResponse } from 'next/server';
import { getStatsSnapshot } from '@/lib/statsCache';
import { eloHistory } from '@/lib/statsEngine';

export const dynamic = 'force-dynamic';

const parseDate = (v: string | null) => {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

// GET /api/stats/elo-history[?from=ISO&to=ISO][&includeRetired=1]
// -> { playerIds, points: [{ date: 'yyyy-MM-dd', [playerId]: elo }] }
// ELO is the all-time rating; the period only limits which days are shown.
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const from = parseDate(searchParams.get('from'));
    const to = parseDate(searchParams.get('to'));
    const includeRetired = searchParams.get('includeRetired') === '1';
    const snapshot = getStatsSnapshot();

    const key = `elo-history:${from?.toISOString()}:${to?.toISOString()}:${includeRetired}`;
    const history = snapshot.memo(key, () => {
      const played = new Set(snapshot.matches.flatMap(m => m.players));
      const ids = snapshot.rawPlayers
        .filter(p => played.has(p.id) && (includeRetired || p.status === 'active'))
        .map(p => p.id);
      return eloHistory(snapshot.eloSteps, ids, from, to);
    });
    return NextResponse.json(history);
  } catch (error) {
    console.error('Error fetching ELO history: ', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
