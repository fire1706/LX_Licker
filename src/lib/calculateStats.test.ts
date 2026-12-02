import { describe, expect, it } from 'vitest';
import {
  calculateLevel, calculateStatsAndAchievements, computeEloChange, eloMarginMultiplier, expectedScore,
  getXpForNextLevel, K_FACTOR, STARTING_ELO,
} from '@/lib/calculateStats';
import { achievements } from '@/lib/achievements';
import { byId, match, players } from '@/test/fixtures';

const stats = (ids: string[], ms: Parameters<typeof calculateStatsAndAchievements>[1]) =>
  byId(calculateStatsAndAchievements(players(...ids), ms).playersWithStats);
const ids = (list: { id: string }[]) => list.map(a => a.id);
const day = (n: number) => `2026-07-${String(n).padStart(2, '0')}T10:00:00`;

describe('ELO calculation', () => {
  it('gives equal teams a 50% expectation', () => {
    expect(expectedScore(1200, 1200)).toBe(0.5);
    expect(expectedScore(1400, 1200)).toBeCloseTo(0.7597, 4);
    expect(expectedScore(1200, 1400) + expectedScore(1400, 1200)).toBeCloseTo(1, 10);
  });

  it('uses no margin bonus up to 2 goals and grows quadratically after', () => {
    expect(eloMarginMultiplier(11, 10)).toBe(1);
    expect(eloMarginMultiplier(11, 9)).toBe(1);
    expect(eloMarginMultiplier(11, 0)).toBeCloseTo(2, 10);
    expect(eloMarginMultiplier(2, 11)).toBeCloseTo(1 + (7 / 9) ** 2, 10);
  });

  it('moves K/2 points between equal teams on a close game', () => {
    expect(computeEloChange([1200, 1200], [1200, 1200], 11, 9).change).toBeCloseTo(K_FACTOR / 2, 10);
    expect(computeEloChange([1200, 1200], [1200, 1200], 9, 11).change).toBeCloseTo(-K_FACTOR / 2, 10);
  });

  it('rewards an upset more than an expected win', () => {
    const upset = computeEloChange([1100, 1100], [1300, 1300], 11, 9).change;
    const expected = computeEloChange([1300, 1300], [1100, 1100], 11, 9).change;
    expect(upset).toBeGreaterThan(expected);
    expect(upset + expected).toBeCloseTo(K_FACTOR, 10);
  });

  it('rates teams by their average ELO', () => {
    const mixed = computeEloChange([1000, 1400], [1200, 1200], 11, 9).change;
    expect(mixed).toBeCloseTo(K_FACTOR / 2, 10);
  });

  it('is zero-sum and updates every player of a team equally', () => {
    const { playersWithStats, matchesWithElo } = calculateStatsAndAchievements(
      players('a', 'b', 'c', 'd'),
      [match('a', 'b', 'c', 'd', 11, 9, day(1))],
    );
    const p = byId(playersWithStats);
    expect(p.a.elo).toBeCloseTo(STARTING_ELO + 16, 10);
    expect(p.b.elo).toBeCloseTo(STARTING_ELO + 16, 10);
    expect(p.c.elo).toBeCloseTo(STARTING_ELO - 16, 10);
    expect(p.a.elo + p.b.elo + p.c.elo + p.d.elo).toBeCloseTo(4 * STARTING_ELO, 10);
    expect(matchesWithElo[0].eloChange).toEqual({ team1: 16, team2: -16 });
    expect(p.c.lowestElo).toBeCloseTo(1184, 10);
    expect(p.a.highestElo).toBeCloseTo(1216, 10);
  });

  it('processes matches in date order regardless of input order, without mutating the input', () => {
    const m1 = match('a', 'b', 'c', 'd', 11, 0, day(1));
    const m2 = match('c', 'd', 'a', 'b', 11, 9, day(2));
    const forward = stats(['a', 'b', 'c', 'd'], [m1, m2]);
    const backward = stats(['a', 'b', 'c', 'd'], [m2, m1]);
    expect(forward.a.elo).toBeCloseTo(backward.a.elo, 10);
    expect(m1.eloChange).toBeUndefined();
  });

  it('skips matches with unknown players', () => {
    const p = stats(['a', 'b', 'c'], [match('a', 'b', 'c', 'ghost', 11, 3, day(1))]);
    expect(Object.values(p).every(x => x.elo === STARTING_ELO && x.wins === 0)).toBe(true);
  });
});

describe('XP and levels', () => {
  it('maps XP to levels', () => {
    expect(calculateLevel(0)).toBe(1);
    expect(calculateLevel(24)).toBe(1);
    expect(calculateLevel(25)).toBe(2);
    expect(calculateLevel(100)).toBe(3);
    expect(getXpForNextLevel(1)).toBe(25);
    expect(calculateLevel(getXpForNextLevel(4))).toBe(5);
  });

  it('gives 25 XP per match, 50 more per win, plus achievement XP', () => {
    const p = stats(['a', 'b', 'c', 'd'], [match('a', 'b', 'c', 'd', 11, 9, day(1))]);
    // Note: achievements detected inside the match loop (King of the Hill, Outsider, The Wall,
    // Giant Killer, ELO milestones, Comeback Kid...) are listed but currently add no XP.
    expect(ids(p.a.achievements)).toEqual(expect.arrayContaining(['firstBlood', 'clutchPlayer', 'kingOfTheHill']));
    expect(p.a.xp).toBe(75 + achievements.firstBlood.xp + achievements.clutchPlayer.xp);
    expect(p.c.xp).toBe(25 + achievements.clutchPlayer.xp);
    expect(p.a.level).toBe(calculateLevel(p.a.xp));
  });
});

describe('streaks and form', () => {
  const p = stats(['a', 'b', 'c', 'd'], [
    match('a', 'b', 'c', 'd', 11, 5, '2026-07-01T10:00:00'),
    match('a', 'b', 'c', 'd', 11, 6, '2026-07-01T11:00:00'),
    match('a', 'b', 'c', 'd', 11, 7, '2026-07-01T12:00:00'),
    match('a', 'c', 'b', 'd', 3, 11, '2026-07-02T10:00:00'),
    match('a', 'c', 'b', 'd', 11, 8, '2026-07-02T11:00:00'),
  ]);

  it('tracks longest and current streaks', () => {
    expect(p.a.longestWinStreak).toBe(3);
    expect(p.a.currentWinStreak).toBe(1);
    expect(p.a.currentLossStreak).toBe(0);
    expect(p.d.longestLossStreak).toBe(3);
    expect(p.d.currentLossStreak).toBe(1);
    expect(p.d.currentWinStreak).toBe(0);
    expect(p.b.longestWinStreak).toBe(4);
    expect(p.b.currentLossStreak).toBe(1);
  });

  it('keeps the last 5 results as form', () => {
    expect(p.a.form).toEqual(['W', 'W', 'W', 'L', 'W']);
    expect(p.d.form).toEqual(['L', 'L', 'L', 'W', 'L']);
    expect(p.a.wins).toBe(4);
    expect(p.a.goalsFor).toBe(11 * 4 + 3);
  });
});

describe('achievements', () => {
  it('awards win, streak and score based achievements', () => {
    const p = stats(['a', 'b', 'c', 'd'], [
      match('a', 'b', 'c', 'd', 11, 0, '2026-07-01T10:00:00'),
      match('a', 'b', 'c', 'd', 11, 9, '2026-07-01T11:00:00'),
      match('a', 'b', 'c', 'd', 11, 1, '2026-07-01T12:00:00'),
    ]);
    expect(ids(p.a.achievements)).toEqual(expect.arrayContaining(['firstBlood', 'hotStreak', 'cleanSheet', 'dominator', 'clutchPlayer', 'theWall']));
    expect(ids(p.a.achievements)).not.toContain('noviceVictor');
    expect(ids(p.c.achievements)).toEqual(expect.arrayContaining(['unluckyStreak', 'bruisedEgo']));
    expect(ids(p.c.achievements)).not.toContain('firstBlood');
  });

  it('gives King of the Hill to one top-rated active player', () => {
    const p = stats(['a', 'b', 'c', 'd'], [match('a', 'b', 'c', 'd', 11, 3, day(1))]);
    const kings = Object.values(p).filter(x => ids(x.achievements).includes('kingOfTheHill'));
    expect(kings).toHaveLength(1);
    expect(['a', 'b']).toContain(kings[0].id);
  });

  it('awards each achievement once, sorted by XP', () => {
    const ms = Array.from({ length: 6 }, (_, i) => match('a', 'b', 'c', 'd', 11, 0, day(i + 1)));
    const a = stats(['a', 'b', 'c', 'd'], ms).a;
    const list = ids(a.achievements);
    expect(new Set(list).size).toBe(list.length);
    expect(list).toEqual(expect.arrayContaining(['perfectGame', 'noviceVictor', 'unstoppableForce', 'dynamicDuo']));
    const xps = a.achievements.map(x => achievements[x.id].xp);
    expect([...xps].sort((x, y) => y - x)).toEqual(xps);
  });

  it('awards ELO Master only after 10 consecutive matches finished above 1300', () => {
    // a+b keep beating c+d 11-0. Count how many of their matches ended above 1300.
    const run = (n: number) => Array.from({ length: n }, (_, i) => match('a', 'b', 'c', 'd', 11, 0, day(i + 1)));
    const aboveCount = (n: number) => {
      let elo = STARTING_ELO, count = 0;
      for (let i = 0; i < n; i++) {
        elo += computeEloChange([elo, elo], [2 * STARTING_ELO - elo, 2 * STARTING_ELO - elo], 11, 0).change;
        if (elo > 1300) count++;
      }
      return count;
    };
    // Find the smallest run where 10 matches ended above 1300.
    let n = 1;
    while (aboveCount(n) < 10) n++;
    expect(ids(stats(['a', 'b', 'c', 'd'], run(n - 1)).a.achievements)).not.toContain('eloMaster');
    expect(ids(stats(['a', 'b', 'c', 'd'], run(n)).a.achievements)).toContain('eloMaster');
  });
});
