import { NextResponse } from 'next/server';
import { getSeasons, getStatsSnapshot } from '@/lib/statsCache';
import { computeSeasonStandings, findSeasonById, getSeasonLengthMonths, getSeasonMinMatches, seasonForDate } from '@/lib/seasons';

export const dynamic = 'force-dynamic';

// GET /api/stats/seasons[?season=2026-Q3]
// -> { lengthMonths, minMatches, seasons: [...newest first], titles, season, standings }
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const snapshot = getStatsSnapshot();
    const len = getSeasonLengthMonths();
    const { seasons, titles } = getSeasons(snapshot);

    const requested = searchParams.get('season');
    const season = requested ? findSeasonById(requested, len) : seasonForDate(new Date(), len);
    if (!season) return NextResponse.json({ error: 'Unknown season' }, { status: 404 });

    const standings = snapshot.memo(`season-standings:${season.id}`, () =>
      computeSeasonStandings(snapshot.rawPlayers, snapshot.matches, season));
    const summary = seasons.find(s => s.id === season.id);

    return NextResponse.json({
      lengthMonths: len,
      minMatches: getSeasonMinMatches(),
      seasons,
      titles,
      season: summary ?? { ...season, finished: false, current: false, matchCount: 0, championId: null },
      standings,
    });
  } catch (error) {
    console.error('Error fetching seasons: ', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
