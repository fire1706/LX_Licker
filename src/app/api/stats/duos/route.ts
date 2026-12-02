import { NextResponse } from 'next/server';
import { getStatsSnapshot } from '@/lib/statsCache';
import { bestAndWorstDuos, computeDuoStats, getDuoMinMatches } from '@/lib/statsEngine';
import { findSeasonById, getSeasonLengthMonths, isInSeason } from '@/lib/seasons';

export const dynamic = 'force-dynamic';

// GET /api/stats/duos[?season=2026-Q3] -> { minMatches, duos, best, worst }
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const seasonId = searchParams.get('season');
    const season = seasonId ? findSeasonById(seasonId, getSeasonLengthMonths()) : undefined;
    if (seasonId && !season) return NextResponse.json({ error: 'Unknown season' }, { status: 404 });

    const snapshot = getStatsSnapshot();
    const minMatches = getDuoMinMatches();
    const result = snapshot.memo(`duos:${season?.id ?? 'all'}:${minMatches}`, () => {
      const matches = season ? snapshot.matches.filter(m => isInSeason(m, season)) : snapshot.matches;
      const duos = computeDuoStats(matches, minMatches);
      return { minMatches, duos, ...bestAndWorstDuos(duos) };
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error('Error fetching duo stats: ', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
