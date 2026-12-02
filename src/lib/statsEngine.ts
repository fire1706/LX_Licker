/**
 * Pure statistics derived from the full list of matches. No database access here,
 * so everything can be unit-tested with fixture data. Server routes get these
 * through the cache in `statsCache.ts`.
 */
import { format } from 'date-fns';
import { Match, Player } from '@/types';
import { computeEloChange, STARTING_ELO } from '@/lib/calculateStats';

export const sortByDate = (matches: Match[]) =>
  [...matches].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

const team1Won = (m: Match) => m.team1Score > m.team2Score;
const margin = (m: Match) => Math.abs(m.team1Score - m.team2Score);
/** Local calendar day of the host, e.g. "2026-10-14". */
export const dayKey = (date: string | Date) => format(new Date(date), 'yyyy-MM-dd');
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Duo minimum matches. Env `DUO_MIN_MATCHES` for now; may move to admin settings later. */
export function getDuoMinMatches(): number {
  const raw = Number(process.env.DUO_MIN_MATCHES);
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 5;
}

// ---------------------------------------------------------------------------
// ELO replay
// ---------------------------------------------------------------------------

export interface EloStep {
  match: Match;
  before: Record<string, number>; // ELO of the 4 players before the match
  after: Record<string, number>;  // ELO of the 4 players after the match
  change: number;                 // ELO change for team 1
  winnerWinProbability: number;   // pre-match probability that the eventual winner would win
}

/**
 * Replays ELO over the matches in date order, with the same rules as
 * calculateStatsAndAchievements (matches with unknown players are skipped).
 */
export function replayElo(playerIds: string[], matches: Match[]): { steps: EloStep[]; final: Record<string, number> } {
  const elo: Record<string, number> = {};
  playerIds.forEach(id => { elo[id] = STARTING_ELO; });
  const steps: EloStep[] = [];
  for (const m of sortByDate(matches)) {
    const ids = [...m.team1, ...m.team2];
    if (!ids.every(id => id in elo)) continue;
    const before: Record<string, number> = {};
    ids.forEach(id => { before[id] = elo[id]; });
    const { change, expectedTeam1 } = computeEloChange(m.team1.map(id => elo[id]), m.team2.map(id => elo[id]), m.team1Score, m.team2Score);
    m.team1.forEach(id => { elo[id] += change; });
    m.team2.forEach(id => { elo[id] -= change; });
    const after: Record<string, number> = {};
    ids.forEach(id => { after[id] = elo[id]; });
    steps.push({ match: m, before, after, change, winnerWinProbability: team1Won(m) ? expectedTeam1 : 1 - expectedTeam1 });
  }
  return { steps, final: elo };
}

// ---------------------------------------------------------------------------
// ELO history chart
// ---------------------------------------------------------------------------

export interface EloHistory {
  playerIds: string[];
  /** One point per day with matches (plus a starting point), values = ELO at end of that day. */
  points: Array<{ date: string } & Record<string, number | string>>;
}

/**
 * End-of-day ELO for each player, restricted to [from, to). The first point holds
 * everyone's ELO at `from`, so lines start where the period starts.
 */
export function eloHistory(steps: EloStep[], playerIds: string[], from?: Date, to?: Date): EloHistory {
  const fromT = from ? from.getTime() : -Infinity;
  const toT = to ? to.getTime() : Infinity;
  const elo: Record<string, number> = {};
  playerIds.forEach(id => { elo[id] = STARTING_ELO; });

  const snapshot = (date: string) => {
    const point: { date: string } & Record<string, number | string> = { date };
    playerIds.forEach(id => { point[id] = round1(elo[id]); });
    return point;
  };

  const points: EloHistory['points'] = [];
  let started = false;
  let currentDay: string | null = null;

  for (const step of steps) {
    const t = new Date(step.match.date).getTime();
    if (t >= toT) break;
    if (t >= fromT && !started) {
      started = true;
      // Starting point, dated the day before: ELO at the end of the day before the
      // period (or before the first match for "all time").
      points.push(snapshot(dayKey(new Date(from ? fromT - 1 : t - 24 * 3600 * 1000))));
    }
    const day = dayKey(step.match.date);
    if (started && currentDay !== null && day !== currentDay) points.push(snapshot(currentDay));
    for (const [id, value] of Object.entries(step.after)) if (id in elo) elo[id] = value;
    if (started) currentDay = day;
  }
  if (started && currentDay !== null) points.push(snapshot(currentDay));
  if (!started && from) points.push(snapshot(dayKey(new Date(fromT - 1)))); // no matches in period
  return { playerIds, points };
}

// ---------------------------------------------------------------------------
// Duos
// ---------------------------------------------------------------------------

export interface DuoStat {
  playerIds: [string, string];
  matches: number;
  wins: number;
  losses: number;
  winRate: number; // 0–100
  goalsFor: number;
  goalsAgainst: number;
  eligible: boolean;
}

export const duoKey = (a: string, b: string) => [a, b].sort().join('|');

export function computeDuoStats(matches: Match[], minMatches = getDuoMinMatches()): DuoStat[] {
  const map = new Map<string, DuoStat>();
  for (const m of matches) {
    for (const [team, gf, ga] of [[m.team1, m.team1Score, m.team2Score], [m.team2, m.team2Score, m.team1Score]] as const) {
      if (team[0] === team[1]) continue;
      const key = duoKey(team[0], team[1]);
      const d = map.get(key) ?? {
        playerIds: [...team].sort() as [string, string], matches: 0, wins: 0, losses: 0, winRate: 0, goalsFor: 0, goalsAgainst: 0, eligible: false,
      };
      d.matches++;
      if (gf > ga) d.wins++; else d.losses++;
      d.goalsFor += gf;
      d.goalsAgainst += ga;
      map.set(key, d);
    }
  }
  return Array.from(map.values())
    .map(d => ({ ...d, winRate: round1((d.wins / d.matches) * 100), eligible: d.matches >= minMatches }))
    .sort((a, b) =>
      Number(b.eligible) - Number(a.eligible) ||
      b.winRate - a.winRate ||
      b.matches - a.matches ||
      (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst));
}

export function bestAndWorstDuos(duos: DuoStat[], count = 3) {
  const eligible = duos.filter(d => d.eligible);
  const best = eligible.slice(0, count);
  const worst = [...eligible]
    .sort((a, b) => a.winRate - b.winRate || b.matches - a.matches)
    .filter(d => !best.includes(d))
    .slice(0, count);
  return { best, worst };
}

// ---------------------------------------------------------------------------
// Records & goal stats
// ---------------------------------------------------------------------------

export interface MatchRef {
  matchId: string;
  date: string;
  team1: [string, string];
  team2: [string, string];
  team1Score: number;
  team2Score: number;
}
const ref = (m: Match): MatchRef => ({
  matchId: m.id, date: m.date, team1: m.team1, team2: m.team2, team1Score: m.team1Score, team2Score: m.team2Score,
});

export interface PlayerGoalStats {
  playerId: string;
  matches: number;
  avgGoalDiff: number;        // average (goals for − goals against) per match
  closeMatches: number;       // decided by 2 goals or fewer
  closeWins: number;
  closeWinRate: number | null; // 0–100, null without close matches
  whitewashesGiven: number;   // wins where the opponents scored 0
  whitewashesTaken: number;
}

export interface Records {
  totalMatches: number;
  biggestWins: Array<MatchRef & { margin: number }>;
  biggestUpsets: Array<MatchRef & { winnerWinProbability: number }>;
  longestWinStreaks: Array<{ playerId: string; streak: number; current: number }>;
  longestLossStreaks: Array<{ playerId: string; streak: number }>;
  mostMatchesInADay: Array<{ playerId: string; date: string; count: number }>;
  busiestDays: Array<{ date: string; count: number }>;
  highestElo: Array<{ playerId: string; elo: number; date: string }>;
  whitewashes: { count: number; recent: MatchRef[] };
  averageMargin: number;
  averageTotalGoals: number;
  closeMatchShare: number; // % of matches decided by ≤ 2 goals
  playerGoalStats: PlayerGoalStats[];
}

export const CLOSE_MATCH_MARGIN = 2;

export function computeRecords(players: Player[], matches: Match[], steps: EloStep[], top = 5): Records {
  const sorted = sortByDate(matches);
  const newestFirst = [...sorted].reverse();

  const biggestWins = newestFirst
    .map(m => ({ ...ref(m), margin: margin(m) }))
    .sort((a, b) => b.margin - a.margin)
    .slice(0, top);

  const biggestUpsets = [...steps]
    .reverse()
    .filter(s => s.winnerWinProbability < 0.5)
    .sort((a, b) => a.winnerWinProbability - b.winnerWinProbability)
    .slice(0, top)
    .map(s => ({ ...ref(s.match), winnerWinProbability: round1(s.winnerWinProbability * 100) }));

  const longestWinStreaks = players
    .filter(p => p.longestWinStreak > 0)
    .sort((a, b) => b.longestWinStreak - a.longestWinStreak || b.currentWinStreak - a.currentWinStreak)
    .slice(0, top)
    .map(p => ({ playerId: p.id, streak: p.longestWinStreak, current: p.currentWinStreak }));
  const longestLossStreaks = players
    .filter(p => p.longestLossStreak > 0)
    .sort((a, b) => b.longestLossStreak - a.longestLossStreak)
    .slice(0, 3)
    .map(p => ({ playerId: p.id, streak: p.longestLossStreak }));

  // Matches per player per day, and per day overall.
  const perPlayerDay = new Map<string, number>();
  const perDay = new Map<string, number>();
  for (const m of sorted) {
    const day = dayKey(m.date);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
    for (const id of new Set(m.players)) {
      const k = `${id}|${day}`;
      perPlayerDay.set(k, (perPlayerDay.get(k) ?? 0) + 1);
    }
  }
  // Best day per player, then the top players.
  const bestDayByPlayer = new Map<string, { date: string; count: number }>();
  for (const [k, count] of perPlayerDay) {
    const [playerId, date] = k.split('|');
    const cur = bestDayByPlayer.get(playerId);
    if (!cur || count > cur.count || (count === cur.count && date > cur.date)) bestDayByPlayer.set(playerId, { date, count });
  }
  const mostMatchesInADay = Array.from(bestDayByPlayer.entries())
    .map(([playerId, v]) => ({ playerId, ...v }))
    .sort((a, b) => b.count - a.count || b.date.localeCompare(a.date))
    .slice(0, top);
  const busiestDays = Array.from(perDay.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => b.count - a.count || b.date.localeCompare(a.date))
    .slice(0, top);

  // Peak ELO per player and when it happened.
  const peak = new Map<string, { elo: number; date: string }>();
  for (const s of steps) {
    for (const [id, elo] of Object.entries(s.after)) {
      const cur = peak.get(id);
      if (!cur || elo > cur.elo) peak.set(id, { elo, date: s.match.date });
    }
  }
  const highestElo = Array.from(peak.entries())
    .map(([playerId, v]) => ({ playerId, elo: round1(v.elo), date: v.date }))
    .sort((a, b) => b.elo - a.elo)
    .slice(0, top);

  const whitewashMatches = newestFirst.filter(m => Math.min(m.team1Score, m.team2Score) === 0);

  const total = sorted.length;
  const averageMargin = total ? round1(sorted.reduce((s, m) => s + margin(m), 0) / total) : 0;
  const averageTotalGoals = total ? round1(sorted.reduce((s, m) => s + m.team1Score + m.team2Score, 0) / total) : 0;
  const closeMatchShare = total ? round1((sorted.filter(m => margin(m) <= CLOSE_MATCH_MARGIN).length / total) * 100) : 0;

  const goalMap = new Map<string, PlayerGoalStats & { diffSum: number }>();
  for (const m of sorted) {
    const close = margin(m) <= CLOSE_MATCH_MARGIN;
    const shutout = Math.min(m.team1Score, m.team2Score) === 0;
    for (const id of m.players) {
      const g = goalMap.get(id) ?? {
        playerId: id, matches: 0, avgGoalDiff: 0, diffSum: 0, closeMatches: 0, closeWins: 0, closeWinRate: null, whitewashesGiven: 0, whitewashesTaken: 0,
      };
      const inTeam1 = m.team1.includes(id);
      const won = inTeam1 === team1Won(m);
      g.matches++;
      g.diffSum += inTeam1 ? m.team1Score - m.team2Score : m.team2Score - m.team1Score;
      if (close) { g.closeMatches++; if (won) g.closeWins++; }
      if (shutout) { if (won) g.whitewashesGiven++; else g.whitewashesTaken++; }
      goalMap.set(id, g);
    }
  }
  const playerGoalStats = Array.from(goalMap.values())
    .map(({ diffSum, ...g }) => ({
      ...g,
      avgGoalDiff: round1(diffSum / g.matches),
      closeWinRate: g.closeMatches ? round1((g.closeWins / g.closeMatches) * 100) : null,
    }))
    .sort((a, b) => (b.closeWinRate ?? -1) - (a.closeWinRate ?? -1) || b.closeMatches - a.closeMatches);

  return {
    totalMatches: total,
    biggestWins,
    biggestUpsets,
    longestWinStreaks,
    longestLossStreaks,
    mostMatchesInADay,
    busiestDays,
    highestElo,
    whitewashes: { count: whitewashMatches.length, recent: whitewashMatches.slice(0, top).map(ref) },
    averageMargin,
    averageTotalGoals,
    closeMatchShare,
    playerGoalStats,
  };
}

// ---------------------------------------------------------------------------
// Activity
// ---------------------------------------------------------------------------

export interface Activity {
  totalMatches: number;
  matchesThisMonth: number;
  perDay: Array<{ date: string; count: number }>;   // last `days` days, oldest first, zeros included
  perWeekday: Array<{ day: string; count: number }>; // Monday first
  perHour: Array<{ hour: number; count: number }>;
  mostActiveThisMonth: Array<{ playerId: string; count: number }>;
  mostActiveByMonth: Array<{ month: string; label: string; playerId: string | null; count: number }>; // newest first
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function computeActivity(matches: Match[], now = new Date(), days = 60, months = 6): Activity {
  const perDayMap = new Map<string, number>();
  const perWeekday = WEEKDAYS.map(day => ({ day, count: 0 }));
  const perHour = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
  const perMonthPlayer = new Map<string, Map<string, number>>();

  for (const m of matches) {
    const d = new Date(m.date);
    const day = dayKey(d);
    perDayMap.set(day, (perDayMap.get(day) ?? 0) + 1);
    perWeekday[(d.getDay() + 6) % 7].count++;
    perHour[d.getHours()].count++;
    const month = format(d, 'yyyy-MM');
    const counts = perMonthPlayer.get(month) ?? new Map<string, number>();
    for (const id of new Set(m.players)) counts.set(id, (counts.get(id) ?? 0) + 1);
    perMonthPlayer.set(month, counts);
  }

  const perDay: Activity['perDay'] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = dayKey(d);
    perDay.push({ date: key, count: perDayMap.get(key) ?? 0 });
  }

  const rank = (counts?: Map<string, number>) =>
    Array.from(counts?.entries() ?? [])
      .map(([playerId, count]) => ({ playerId, count }))
      .sort((a, b) => b.count - a.count || a.playerId.localeCompare(b.playerId));

  const thisMonth = format(now, 'yyyy-MM');
  const mostActiveByMonth: Activity['mostActiveByMonth'] = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const month = format(d, 'yyyy-MM');
    const top = rank(perMonthPlayer.get(month))[0];
    mostActiveByMonth.push({ month, label: format(d, 'MMM yyyy'), playerId: top?.playerId ?? null, count: top?.count ?? 0 });
  }

  return {
    totalMatches: matches.length,
    matchesThisMonth: matches.filter(m => format(new Date(m.date), 'yyyy-MM') === thisMonth).length,
    perDay,
    perWeekday,
    perHour,
    mostActiveThisMonth: rank(perMonthPlayer.get(thisMonth)).slice(0, 5),
    mostActiveByMonth,
  };
}

// ---------------------------------------------------------------------------
// Head-to-head form
// ---------------------------------------------------------------------------

export interface FormEntry extends MatchRef {
  result: 'W' | 'L'; // from the point of view of the first player / first team
}

const sameTeam = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

/**
 * Last `limit` results (newest first) between two players as opponents
 * (`side1 = [p1]`, `side2 = [p2]`) or between two exact teams (2 ids each).
 */
export function headToHeadForm(matches: Match[], side1: string[], side2: string[], limit = 5): FormEntry[] {
  const isTeams = side1.length === 2 && side2.length === 2;
  const res: FormEntry[] = [];
  for (const m of [...sortByDate(matches)].reverse()) {
    let side1IsTeam1: boolean;
    if (isTeams) {
      if (sameTeam(m.team1, side1) && sameTeam(m.team2, side2)) side1IsTeam1 = true;
      else if (sameTeam(m.team2, side1) && sameTeam(m.team1, side2)) side1IsTeam1 = false;
      else continue;
    } else {
      const [a] = side1;
      const [b] = side2;
      if (m.team1.includes(a) && m.team2.includes(b)) side1IsTeam1 = true;
      else if (m.team2.includes(a) && m.team1.includes(b)) side1IsTeam1 = false;
      else continue;
    }
    res.push({ ...ref(m), result: side1IsTeam1 === team1Won(m) ? 'W' : 'L' });
    if (res.length >= limit) break;
  }
  return res;
}
