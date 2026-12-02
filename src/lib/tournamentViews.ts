/**
 * Pure helpers that turn stored tournament matches into display structures
 * (league table, cup rounds). Shared by the tournament page, TV view and /tv.
 */
import type { LeagueStanding, TournamentMatch, TournamentTeam } from '@/types';

/** Find the team a set of player ids belongs to. */
export function teamForPlayers(teams: TournamentTeam[], playerIds: string[]): TournamentTeam | undefined {
  if (!playerIds || playerIds.length === 0) return undefined;
  return teams.find(t => playerIds.includes(t.player1) && playerIds.includes(t.player2))
    ?? teams.find(t => t.player1 === playerIds[0] || t.player2 === playerIds[0]);
}

/**
 * League table computed from completed matches (3 points per win, 1 per draw).
 * Sorted by points, goal difference, goals for, then name.
 */
export function computeLeagueStandings(teams: TournamentTeam[], matches: TournamentMatch[]): LeagueStanding[] {
  const table = new Map<string, LeagueStanding>();
  for (const t of teams) {
    table.set(t.id, {
      teamId: t.id, teamName: t.name, played: 0, wins: 0, draws: 0, losses: 0,
      goalsFor: 0, goalsAgainst: 0, goalDifference: 0, points: 0,
    });
  }
  for (const m of matches) {
    if (!m.isCompleted || m.isBye) continue;
    const a = teamForPlayers(teams, m.team1);
    const b = teamForPlayers(teams, m.team2);
    if (!a || !b) continue;
    const sa = table.get(a.id)!;
    const sb = table.get(b.id)!;
    sa.played++; sb.played++;
    sa.goalsFor += m.team1Score; sa.goalsAgainst += m.team2Score;
    sb.goalsFor += m.team2Score; sb.goalsAgainst += m.team1Score;
    if (m.team1Score > m.team2Score) { sa.wins++; sb.losses++; sa.points += 3; }
    else if (m.team2Score > m.team1Score) { sb.wins++; sa.losses++; sb.points += 3; }
    else { sa.draws++; sb.draws++; sa.points++; sb.points++; }
  }
  const rows = Array.from(table.values());
  rows.forEach(r => { r.goalDifference = r.goalsFor - r.goalsAgainst; });
  return rows.sort((x, y) =>
    y.points - x.points ||
    y.goalDifference - x.goalDifference ||
    y.goalsFor - x.goalsFor ||
    x.teamName.localeCompare(y.teamName));
}

export interface CupPairing {
  key: string;
  team1Name: string;
  team2Name: string | null;
  team1Ids: string[];
  team2Ids: string[];
  score1: number | null;
  score2: number | null;
  winner: string | null;
  isBye: boolean;
  isGoldenGoal: boolean;
  isPlaceholder?: boolean;
}

export interface CupRoundView {
  round: number;
  name: string;
  pairings: CupPairing[];
}

function cupRoundName(teamsInRound: number): string {
  if (teamsInRound <= 2) return 'Final';
  if (teamsInRound <= 4) return 'Semi-final';
  if (teamsInRound <= 8) return 'Quarter-final';
  return `Round of ${teamsInRound}`;
}

/**
 * Group cup matches into rounds of pairings (aggregating two legs and golden
 * goal tie-breakers), then add empty placeholder rounds up to the final so a
 * full bracket can be drawn.
 */
export function buildCupRounds(matches: TournamentMatch[], teamCount: number): CupRoundView[] {
  const byRound = new Map<number, TournamentMatch[]>();
  for (const m of matches) {
    const r = m.round || 1;
    if (!byRound.has(r)) byRound.set(r, []);
    byRound.get(r)!.push(m);
  }
  const rounds: CupRoundView[] = [];
  for (const r of Array.from(byRound.keys()).sort((a, b) => a - b)) {
    const ms = byRound.get(r)!;
    const pairings: CupPairing[] = [];
    const keyOf = (m: TournamentMatch) => [m.team1Name, m.team2Name].sort().join('|');
    for (const m of ms) {
      if (m.isBye) {
        pairings.push({
          key: `bye-${m.team1Name}`, team1Name: m.team1Name, team2Name: null, team1Ids: m.team1, team2Ids: [],
          score1: null, score2: null, winner: m.team1Name, isBye: true, isGoldenGoal: false,
        });
        continue;
      }
      if (m.roundName?.includes('Golden Goal')) continue;
      const key = keyOf(m);
      if (pairings.some(p => p.key === key)) continue;
      const legs = ms.filter(x => !x.isBye && !x.roundName?.includes('Golden Goal') && keyOf(x) === key);
      const played = legs.filter(x => x.isCompleted);
      const goalsFor = (name: string) => played.reduce((acc, x) => acc + (x.team1Name === name ? x.team1Score : x.team2Score), 0);
      const score1 = played.length ? goalsFor(m.team1Name) : null;
      const score2 = played.length ? goalsFor(m.team2Name) : null;
      let winner: string | null = null;
      let isGoldenGoal = false;
      if (legs.every(x => x.isCompleted) && score1 !== null && score2 !== null) {
        if (score1 > score2) winner = m.team1Name;
        else if (score2 > score1) winner = m.team2Name;
        else {
          const gg = ms.find(x => x.roundName?.includes('Golden Goal') && x.isCompleted && keyOf(x) === key);
          if (gg) {
            winner = gg.team1Score > gg.team2Score ? gg.team1Name : gg.team2Name;
            isGoldenGoal = true;
          }
        }
      }
      pairings.push({
        key, team1Name: m.team1Name, team2Name: m.team2Name, team1Ids: m.team1, team2Ids: m.team2,
        score1, score2, winner, isBye: false, isGoldenGoal,
      });
    }
    rounds.push({ round: r, name: ms[0]?.roundName?.split(' - ')[0] || `Round ${r}`, pairings });
  }

  // Placeholders for rounds not generated yet.
  if (teamCount >= 2) {
    let size = 1;
    while (size < teamCount) size *= 2;
    const totalRounds = Math.log2(size);
    for (let r = rounds.length + 1; r <= totalRounds; r++) {
      const teamsInRound = size / 2 ** (r - 1);
      const pairings: CupPairing[] = Array.from({ length: teamsInRound / 2 }, (_, i) => ({
        key: `tbd-${r}-${i}`, team1Name: 'TBD', team2Name: 'TBD', team1Ids: [], team2Ids: [],
        score1: null, score2: null, winner: null, isBye: false, isGoldenGoal: false, isPlaceholder: true,
      }));
      rounds.push({ round: r, name: cupRoundName(teamsInRound), pairings });
    }
  }
  return rounds;
}

export const TOURNAMENT_TYPE_LABELS: Record<string, string> = {
  league: 'League',
  cup: 'Cup',
  double_elimination: 'Double Elimination',
};
