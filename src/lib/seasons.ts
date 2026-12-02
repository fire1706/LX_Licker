import { Match, Player } from '@/types';
import { calculateStatsAndAchievements, STARTING_ELO } from '@/lib/calculateStats';
import { readSetting } from '@/lib/settingsSource';

/**
 * Seasons are fixed calendar blocks (quarters by default) derived from match dates.
 * Nothing is ever reset in the database: a season ranking is simply the stats
 * recomputed from that season's matches only, with everyone starting at 1200.
 */

const ALLOWED_LENGTHS = [1, 2, 3, 4, 6, 12];

/** Season length in months: admin setting, else env `SEASON_LENGTH_MONTHS`, else 3. */
export function getSeasonLengthMonths(): number {
  const raw = Number(readSetting('SEASON_LENGTH_MONTHS'));
  return ALLOWED_LENGTHS.includes(raw) ? raw : 3;
}

/** Minimum season matches to appear as champion (and in the default season ranking). */
export function getSeasonMinMatches(): number {
  const raw = Number(process.env.SEASON_MIN_MATCHES);
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 5;
}

export interface Season {
  id: string;        // e.g. "2026-Q3", "2026-H1", "2026-M07", "2026", "2026-S2"
  label: string;     // e.g. "Q3 2026"
  start: string;     // ISO, inclusive (local midnight)
  end: string;       // ISO, exclusive
  year: number;
  index: number;     // 1-based index of the season within the year
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function seasonNaming(year: number, index: number, lengthMonths: number): { id: string; label: string } {
  switch (lengthMonths) {
    case 12: return { id: `${year}`, label: `${year}` };
    case 6: return { id: `${year}-H${index}`, label: `H${index} ${year}` };
    case 3: return { id: `${year}-Q${index}`, label: `Q${index} ${year}` };
    case 1: return { id: `${year}-M${String(index).padStart(2, '0')}`, label: `${MONTHS[index - 1]} ${year}` };
    default: return { id: `${year}-S${index}`, label: `S${index} ${year}` };
  }
}

export function makeSeason(year: number, index: number, lengthMonths = getSeasonLengthMonths()): Season {
  const startMonth = (index - 1) * lengthMonths;
  const start = new Date(year, startMonth, 1);
  const end = new Date(year, startMonth + lengthMonths, 1);
  return { ...seasonNaming(year, index, lengthMonths), start: start.toISOString(), end: end.toISOString(), year, index };
}

/** The season a date (local time of the host) falls into. */
export function seasonForDate(date: Date | string, lengthMonths = getSeasonLengthMonths()): Season {
  const d = typeof date === 'string' ? new Date(date) : date;
  return makeSeason(d.getFullYear(), Math.floor(d.getMonth() / lengthMonths) + 1, lengthMonths);
}

export function previousSeason(season: Season, lengthMonths = getSeasonLengthMonths()): Season {
  const perYear = 12 / lengthMonths;
  return season.index > 1
    ? makeSeason(season.year, season.index - 1, lengthMonths)
    : makeSeason(season.year - 1, perYear, lengthMonths);
}

export function findSeasonById(id: string, lengthMonths = getSeasonLengthMonths(), now = new Date()): Season | undefined {
  // Walk back from the current season; ids are cheap to generate.
  let s = seasonForDate(now, lengthMonths);
  for (let i = 0; i < 400; i++) {
    if (s.id === id) return s;
    s = previousSeason(s, lengthMonths);
  }
  return undefined;
}

export function isInSeason(match: Pick<Match, 'date'>, season: Season): boolean {
  const t = new Date(match.date).getTime();
  return t >= new Date(season.start).getTime() && t < new Date(season.end).getTime();
}

export interface SeasonStanding {
  playerId: string;
  rank: number;
  elo: number;
  eloChange: number;
  wins: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  matches: number;
  eligible: boolean; // played at least the minimum number of season matches
}

export interface SeasonSummary extends Season {
  finished: boolean;
  current: boolean;
  matchCount: number;
  championId: string | null;
}

type RawPlayer = Parameters<typeof calculateStatsAndAchievements>[0][number];

/** Season ranking: stats from that season's matches only, everyone restarting at 1200. */
export function computeSeasonStandings(
  players: RawPlayer[],
  matches: Match[],
  season: Season,
  minMatches = getSeasonMinMatches(),
): SeasonStanding[] {
  const seasonMatches = matches.filter(m => isInSeason(m, season));
  const { playersWithStats } = calculateStatsAndAchievements(players, seasonMatches);
  const rows = playersWithStats
    .map(p => ({
      playerId: p.id,
      elo: p.elo,
      eloChange: p.elo - STARTING_ELO,
      wins: p.wins,
      losses: p.losses,
      goalsFor: p.goalsFor,
      goalsAgainst: p.goalsAgainst,
      matches: p.wins + p.losses,
      eligible: p.wins + p.losses >= Math.max(1, minMatches),
    }))
    .filter(r => r.matches > 0)
    .sort((a, b) =>
      Number(b.eligible) - Number(a.eligible) ||
      b.elo - a.elo ||
      b.wins - a.wins ||
      a.playerId.localeCompare(b.playerId));
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Champion = highest season ELO among players with enough matches; null if nobody qualifies. */
export function seasonChampion(standings: SeasonStanding[]): string | null {
  const top = standings.find(s => s.eligible);
  return top ? top.playerId : null;
}

/** Every season from the first match until now (newest first), with champions for finished ones. */
export function listSeasons(
  players: RawPlayer[],
  matches: Match[],
  now = new Date(),
  lengthMonths = getSeasonLengthMonths(),
  minMatches = getSeasonMinMatches(),
): SeasonSummary[] {
  const current = seasonForDate(now, lengthMonths);
  const firstMatchTime = matches.reduce((min, m) => Math.min(min, new Date(m.date).getTime()), Infinity);
  const first = Number.isFinite(firstMatchTime) ? seasonForDate(new Date(firstMatchTime), lengthMonths) : current;

  const result: SeasonSummary[] = [];
  let s = current;
  for (let guard = 0; guard < 400; guard++) {
    const seasonMatches = matches.filter(m => isInSeason(m, s));
    const finished = new Date(s.end).getTime() <= now.getTime();
    const championId = finished && seasonMatches.length > 0
      ? seasonChampion(computeSeasonStandings(players, seasonMatches, s, minMatches))
      : null;
    result.push({ ...s, finished, current: s.id === current.id, matchCount: seasonMatches.length, championId });
    if (s.id === first.id || new Date(s.start).getTime() <= new Date(first.start).getTime()) break;
    s = previousSeason(s, lengthMonths);
  }
  return result;
}

/** playerId -> season labels won, newest first, e.g. ["Q3 2026", "Q1 2026"]. */
export function seasonTitlesByPlayer(seasons: SeasonSummary[]): Record<string, string[]> {
  const titles: Record<string, string[]> = {};
  for (const s of seasons) {
    if (!s.championId) continue;
    (titles[s.championId] ??= []).push(s.label);
  }
  return titles;
}
