import { describe, expect, it } from 'vitest';
import {
  computeSeasonStandings, findSeasonById, getSeasonLengthMonths, isInSeason, listSeasons, makeSeason,
  previousSeason, seasonChampion, seasonForDate, seasonTitlesByPlayer,
} from '@/lib/seasons';
import { STARTING_ELO } from '@/lib/calculateStats';
import { match, players } from '@/test/fixtures';

describe('season assignment', () => {
  it('defaults to calendar quarters', () => {
    const prev = process.env.SEASON_LENGTH_MONTHS;
    delete process.env.SEASON_LENGTH_MONTHS;
    expect(getSeasonLengthMonths()).toBe(3);
    process.env.SEASON_LENGTH_MONTHS = '6';
    expect(getSeasonLengthMonths()).toBe(6);
    process.env.SEASON_LENGTH_MONTHS = '5'; // does not divide a year -> default
    expect(getSeasonLengthMonths()).toBe(3);
    if (prev === undefined) delete process.env.SEASON_LENGTH_MONTHS; else process.env.SEASON_LENGTH_MONTHS = prev;
  });

  it('puts dates into the right quarter (local time, boundaries included)', () => {
    expect(seasonForDate(new Date(2026, 0, 1, 0, 0), 3).id).toBe('2026-Q1');
    expect(seasonForDate(new Date(2026, 2, 31, 23, 59), 3).id).toBe('2026-Q1');
    expect(seasonForDate(new Date(2026, 3, 1, 0, 0), 3).id).toBe('2026-Q2');
    expect(seasonForDate(new Date(2026, 8, 15), 3).label).toBe('Q3 2026');
    expect(seasonForDate(new Date(2026, 11, 31, 23, 59), 3).id).toBe('2026-Q4');
  });

  it('supports other season lengths', () => {
    expect(seasonForDate(new Date(2026, 6, 1), 6).label).toBe('H2 2026');
    expect(seasonForDate(new Date(2026, 6, 1), 1).label).toBe('Jul 2026');
    expect(seasonForDate(new Date(2026, 6, 1), 12).id).toBe('2026');
    expect(seasonForDate(new Date(2026, 6, 1), 4).id).toBe('2026-S2');
  });

  it('has half-open [start, end) ranges', () => {
    const q3 = makeSeason(2026, 3, 3);
    expect(new Date(q3.start)).toEqual(new Date(2026, 6, 1));
    expect(new Date(q3.end)).toEqual(new Date(2026, 9, 1));
    expect(isInSeason({ date: new Date(2026, 6, 1).toISOString() }, q3)).toBe(true);
    expect(isInSeason({ date: new Date(2026, 9, 1).toISOString() }, q3)).toBe(false);
  });

  it('walks back across years and finds seasons by id', () => {
    expect(previousSeason(makeSeason(2026, 1, 3), 3).id).toBe('2025-Q4');
    expect(findSeasonById('2025-Q2', 3, new Date(2026, 11, 1))?.label).toBe('Q2 2025');
    expect(findSeasonById('nope', 3, new Date(2026, 11, 1))).toBeUndefined();
  });
});

describe('season ranking', () => {
  const ps = players('a', 'b', 'c', 'd', 'e');
  // Q2: a+b dominate. Q3: c+d dominate, e plays once.
  const ms = [
    ...Array.from({ length: 5 }, (_, i) => match('a', 'b', 'c', 'd', 11, 4, `2026-05-0${i + 1}T12:00:00`)),
    ...Array.from({ length: 5 }, (_, i) => match('c', 'd', 'a', 'b', 11, 6, `2026-08-0${i + 1}T12:00:00`)),
    match('e', 'c', 'a', 'b', 11, 9, '2026-08-10T12:00:00'),
  ];
  const q2 = makeSeason(2026, 2, 3);
  const q3 = makeSeason(2026, 3, 3);

  it('restarts everyone at 1200 and only counts that season', () => {
    const standings = computeSeasonStandings(ps, ms, q3, 5);
    const c = standings.find(s => s.playerId === 'c')!;
    expect(c.matches).toBe(6);
    expect(c.wins).toBe(6);
    // All-time, c would have lost 5 first; in Q3 only the Q3 wins count.
    const d = standings.find(s => s.playerId === 'd')!;
    expect(d.eloChange).toBeCloseTo(d.elo - STARTING_ELO, 10);
    expect(d.elo).toBeGreaterThan(STARTING_ELO);
    // Players without season matches are left out.
    expect(computeSeasonStandings(ps, ms, q2, 5).map(s => s.playerId).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('ranks players below the minimum matches after eligible ones', () => {
    const standings = computeSeasonStandings(ps, ms, q3, 5);
    const e = standings.find(s => s.playerId === 'e')!;
    expect(e.eligible).toBe(false);
    expect(e.rank).toBe(standings.length);
    expect(standings.map(s => s.rank)).toEqual(standings.map((_, i) => i + 1));
  });

  it('crowns the highest eligible ELO as champion', () => {
    expect(['a', 'b']).toContain(seasonChampion(computeSeasonStandings(ps, ms, q2, 5)));
    expect(seasonChampion(computeSeasonStandings(ps, ms, q3, 5))).toBe('c');
    expect(seasonChampion(computeSeasonStandings(ps, ms, q3, 50))).toBeNull();
  });

  it('lists every season since the first match, champions only once finished', () => {
    const now = new Date(2026, 7, 20); // during Q3
    const seasons = listSeasons(ps, ms, now, 3, 5);
    expect(seasons.map(s => s.id)).toEqual(['2026-Q3', '2026-Q2']);
    expect(seasons[0]).toMatchObject({ current: true, finished: false, championId: null, matchCount: 6 });
    expect(seasons[1]).toMatchObject({ current: false, finished: true, matchCount: 5 });
    expect(['a', 'b']).toContain(seasons[1].championId);

    const later = listSeasons(ps, ms, new Date(2027, 0, 5), 3, 5);
    expect(later.map(s => s.id)).toEqual(['2027-Q1', '2026-Q4', '2026-Q3', '2026-Q2']);
    expect(later.find(s => s.id === '2026-Q4')!.championId).toBeNull(); // no matches
    const titles = seasonTitlesByPlayer(later);
    expect(titles.c).toEqual(['Q3 2026']);
  });

  it('works with no matches at all', () => {
    const seasons = listSeasons(ps, [], new Date(2026, 7, 20), 3, 5);
    expect(seasons).toHaveLength(1);
    expect(seasons[0].current).toBe(true);
  });
});
