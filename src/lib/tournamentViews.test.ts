import { describe, it, expect } from 'vitest';
import { buildCupRounds, computeLeagueStandings } from './tournamentViews';
import type { TournamentMatch, TournamentTeam } from '@/types';

const teams: TournamentTeam[] = [
  { id: 'a', name: 'Alpha', player1: 'p1', player2: 'p2' },
  { id: 'b', name: 'Bravo', player1: 'p3', player2: 'p4' },
  { id: 'c', name: 'Charlie', player1: 'p5', player2: 'p6' },
];

let n = 0;
function match(t1: TournamentTeam, t2: TournamentTeam, s1: number, s2: number, extra: Partial<TournamentMatch> = {}): TournamentMatch {
  return {
    id: `m${n++}`, tournamentId: 't', team1: [t1.player1, t1.player2], team2: [t2.player1, t2.player2],
    team1Name: t1.name, team2Name: t2.name, team1Score: s1, team2Score: s2, date: '', players: [],
    isCompleted: true, ...extra,
  };
}

describe('computeLeagueStandings', () => {
  it('awards 3/1/0 points and sorts by points then goal difference', () => {
    const [a, b, c] = teams;
    const table = computeLeagueStandings(teams, [
      match(a, b, 10, 5),
      match(b, c, 7, 7),
      match(c, a, 10, 2),
      match(a, c, 0, 0, { isCompleted: false }), // not played yet
    ]);
    expect(table.map(r => [r.teamName, r.points, r.goalDifference])).toEqual([
      ['Charlie', 4, 8],
      ['Alpha', 3, -3],
      ['Bravo', 1, -5],
    ]);
    expect(table[0]).toMatchObject({ played: 2, wins: 1, draws: 1, losses: 0, goalsFor: 17, goalsAgainst: 9 });
  });
});

describe('buildCupRounds', () => {
  it('aggregates two legs, keeps byes and adds placeholder rounds', () => {
    const [a, b, c] = teams;
    const rounds = buildCupRounds([
      match(a, a, 1, 0, { isBye: true, team2: [], team2Name: 'BYE', round: 1, roundName: 'Semi-final' }),
      match(b, c, 5, 3, { round: 1, roundName: 'Semi-final' }),
      match(c, b, 6, 2, { round: 1, roundName: 'Semi-final', isSecondLeg: true }),
    ], 3);
    expect(rounds).toHaveLength(2);
    expect(rounds[0].pairings).toHaveLength(2);
    const tie = rounds[0].pairings.find(p => !p.isBye)!;
    expect([tie.score1, tie.score2, tie.winner]).toEqual([7, 9, 'Charlie']);
    expect(rounds[1]).toMatchObject({ name: 'Final' });
    expect(rounds[1].pairings[0].isPlaceholder).toBe(true);
  });

  it('uses a golden goal match to break an aggregate draw', () => {
    const [, b, c] = teams;
    const rounds = buildCupRounds([
      match(b, c, 5, 5, { round: 1, roundName: 'Final' }),
      match(b, c, 1, 0, { round: 1, roundName: 'Final - Golden Goal' }),
    ], 2);
    expect(rounds[0].pairings).toHaveLength(1);
    expect(rounds[0].pairings[0]).toMatchObject({ winner: 'Bravo', isGoldenGoal: true });
  });
});
