import { describe, expect, it } from 'vitest';
import { calculateStatsAndAchievements } from '@/lib/calculateStats';
import {
  bestAndWorstDuos, computeActivity, computeDuoStats, computeRecords, eloHistory, headToHeadForm, replayElo,
} from '@/lib/statsEngine';
import { byId, match, players } from '@/test/fixtures';

const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
const ps = players(...ids);
const ms = [
  match('a', 'b', 'c', 'd', 11, 0, '2026-10-01T09:30:00', 'm1'),  // whitewash, margin 11
  match('a', 'b', 'c', 'd', 11, 9, '2026-10-01T12:15:00', 'm2'),  // close
  match('a', 'c', 'b', 'd', 11, 10, '2026-10-01T12:45:00', 'm3'), // close
  match('a', 'b', 'e', 'f', 7, 11, '2026-10-02T12:30:00', 'm4'),  // upset: e+f at 1200 vs a+b above
  match('c', 'd', 'a', 'b', 11, 3, '2026-10-05T17:00:00', 'm5'),  // upset
  match('a', 'b', 'c', 'd', 11, 5, '2026-11-03T12:10:00', 'm6'),
];

describe('ELO replay', () => {
  it('matches the leaderboard calculation', () => {
    const { final, steps } = replayElo(ids, ms);
    const board = byId(calculateStatsAndAchievements(ps, ms).playersWithStats);
    for (const id of ids) expect(final[id]).toBeCloseTo(board[id].elo, 10);
    expect(steps).toHaveLength(ms.length);
    expect(steps[0].after.a).toBeCloseTo(steps[0].before.a + steps[0].change, 10);
  });
});

describe('ELO history', () => {
  const { steps } = replayElo(ids, ms);

  it('has one end-of-day point per match day plus a starting point', () => {
    const h = eloHistory(steps, ['a', 'e']);
    expect(h.points.map(p => p.date)).toEqual(['2026-09-30', '2026-10-01', '2026-10-02', '2026-10-05', '2026-11-03']);
    expect(h.points[0].a).toBe(1200);
    const final = replayElo(ids, ms).final;
    expect(h.points.at(-1)!.a).toBeCloseTo(final.a, 1);
    // e only played on Oct 2 and keeps that value afterwards
    expect(h.points[2].e).toBe(h.points[4].e);
  });

  it('limits the chart to a period, starting from the ELO before it', () => {
    const from = new Date(2026, 10, 1);
    const h = eloHistory(steps, ['a'], from, new Date(2026, 11, 1));
    expect(h.points.map(p => p.date)).toEqual(['2026-10-31', '2026-11-03']);
    expect(h.points[0].a).toBeCloseTo(steps[4].after.a, 1);
  });

  it('returns a flat starting point for an empty period', () => {
    const h = eloHistory(steps, ['a'], new Date(2026, 11, 1), new Date(2027, 0, 1));
    expect(h.points).toHaveLength(1);
  });
});

describe('duo stats', () => {
  const duos = computeDuoStats(ms, 3);
  const ab = duos.find(d => d.playerIds.join() === 'a,b')!;

  it('counts win rate per pair of teammates, regardless of order', () => {
    expect(ab).toMatchObject({ matches: 5, wins: 3, losses: 2, winRate: 60, eligible: true });
    expect(ab.goalsFor).toBe(11 + 11 + 7 + 3 + 11);
    const cd = duos.find(d => d.playerIds.join() === 'c,d')!;
    expect(cd).toMatchObject({ matches: 4, wins: 1, winRate: 25, eligible: true });
    const ac = duos.find(d => d.playerIds.join() === 'a,c')!;
    expect(ac).toMatchObject({ matches: 1, eligible: false });
  });

  it('ranks eligible duos first by win rate and picks best/worst', () => {
    expect(duos[0].playerIds).toEqual(['a', 'b']);
    expect(duos.slice(0, 2).every(d => d.eligible)).toBe(true);
    const { best, worst } = bestAndWorstDuos(duos, 1);
    expect(best[0].playerIds).toEqual(['a', 'b']);
    expect(worst[0].playerIds).toEqual(['c', 'd']);
  });
});

describe('records', () => {
  const { steps } = replayElo(ids, ms);
  const board = calculateStatsAndAchievements(ps, ms).playersWithStats;
  const r = computeRecords(board, ms, steps);

  it('finds the biggest wins and whitewashes', () => {
    expect(r.biggestWins[0]).toMatchObject({ matchId: 'm1', margin: 11 });
    expect(r.whitewashes.count).toBe(1);
    expect(r.whitewashes.recent[0].matchId).toBe('m1');
  });

  it('finds upsets (wins by the lower-rated team)', () => {
    expect(r.biggestUpsets.map(u => u.matchId)).toEqual(expect.arrayContaining(['m4', 'm5']));
    expect(r.biggestUpsets.every(u => u.winnerWinProbability < 50)).toBe(true);
  });

  it('counts matches per day', () => {
    expect(r.busiestDays[0]).toEqual({ date: '2026-10-01', count: 3 });
    expect(r.mostMatchesInADay[0]).toMatchObject({ date: '2026-10-01', count: 3 });
  });

  it('reports streak records from the player stats', () => {
    expect(r.longestWinStreaks[0]).toMatchObject({ playerId: 'a', streak: 3 });
    expect(r.longestLossStreaks[0].streak).toBeGreaterThanOrEqual(3);
  });

  it('computes goal stats', () => {
    expect(r.totalMatches).toBe(6);
    expect(r.averageMargin).toBeCloseTo((11 + 2 + 1 + 4 + 8 + 6) / 6, 1);
    expect(r.closeMatchShare).toBeCloseTo(33.3, 1);
    const a = r.playerGoalStats.find(g => g.playerId === 'a')!;
    expect(a).toMatchObject({ matches: 6, closeMatches: 2, closeWins: 2, closeWinRate: 100, whitewashesGiven: 1 });
    const d = r.playerGoalStats.find(g => g.playerId === 'd')!;
    expect(d).toMatchObject({ closeMatches: 2, closeWins: 0, closeWinRate: 0, whitewashesTaken: 1 });
    const e = r.playerGoalStats.find(g => g.playerId === 'e')!;
    expect(e.closeWinRate).toBeNull();
    expect(e.avgGoalDiff).toBe(4);
  });
});

describe('activity', () => {
  const a = computeActivity(ms, new Date(2026, 10, 20), 60, 3);

  it('counts per weekday and hour', () => {
    // Oct 1 2026 is a Thursday
    expect(a.perWeekday.find(d => d.day === 'Thu')!.count).toBe(3);
    expect(a.perWeekday.reduce((s, d) => s + d.count, 0)).toBe(6);
    expect(a.perHour[12].count).toBe(4);
    expect(a.perHour[9].count).toBe(1);
  });

  it('fills the last N days including zero days', () => {
    expect(a.perDay).toHaveLength(60);
    expect(a.perDay.at(-1)!.date).toBe('2026-11-20');
    expect(a.perDay.find(d => d.date === '2026-10-01')!.count).toBe(3);
    expect(a.perDay.find(d => d.date === '2026-10-03')!.count).toBe(0);
  });

  it('finds the most active players per month', () => {
    expect(a.matchesThisMonth).toBe(1);
    expect(a.mostActiveThisMonth).toHaveLength(4);
    expect(a.mostActiveByMonth.map(m => m.month)).toEqual(['2026-11', '2026-10', '2026-09']);
    expect(a.mostActiveByMonth[1]).toMatchObject({ playerId: 'a', count: 5 });
    expect(a.mostActiveByMonth[2]).toMatchObject({ playerId: null, count: 0 });
  });
});

describe('head-to-head form', () => {
  it('lists the last results between two players as opponents, newest first', () => {
    const form = headToHeadForm(ms, ['a'], ['d'], 5);
    expect(form.map(f => f.matchId)).toEqual(['m6', 'm5', 'm3', 'm2', 'm1']);
    expect(form.map(f => f.result)).toEqual(['W', 'L', 'W', 'W', 'W']);
    expect(headToHeadForm(ms, ['a'], ['b'], 5).map(f => f.matchId)).toEqual(['m3']); // only as opponents
  });

  it('lists exact team matchups in either order', () => {
    const form = headToHeadForm(ms, ['b', 'a'], ['d', 'c'], 3);
    expect(form.map(f => f.matchId)).toEqual(['m6', 'm5', 'm2']);
    expect(form.map(f => f.result)).toEqual(['W', 'L', 'W']);
    expect(headToHeadForm(ms, ['a', 'c'], ['e', 'f'])).toEqual([]);
  });
});
