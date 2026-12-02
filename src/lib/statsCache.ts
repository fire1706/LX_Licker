/**
 * One place where all stats are recomputed from the database, cached in memory.
 *
 * The cache key is SQLite's own change tracking, so no write route has to remember
 * to invalidate anything:
 *  - `total_changes()` counts every row inserted/updated/deleted through this
 *    process's connection (all API routes share one connection, see database.ts);
 *  - `PRAGMA data_version` changes when another process/connection writes the file
 *    (e.g. a manual fix with a SQLite tool, a restored backup).
 * Any write (players, matches, tournaments...) therefore triggers a recompute on the
 * next read; reads in between are served from memory.
 */
import { getDb } from '@/lib/database';
import { Match, Player } from '@/types';
import { calculateStatsAndAchievements } from '@/lib/calculateStats';
import { EloStep, replayElo, sortByDate } from '@/lib/statsEngine';
import { SeasonSummary, getSeasonLengthMonths, listSeasons, seasonForDate, seasonTitlesByPlayer } from '@/lib/seasons';

export type RawPlayer = Pick<Player, 'id' | 'firstName' | 'lastName' | 'acronym' | 'status' | 'nickname' | 'imageUrl'>;

export interface StatsSnapshot {
  key: string;
  computedAt: string;
  rawPlayers: RawPlayer[];
  /** All matches, oldest first, without computed ELO fields. */
  matches: Match[];
  /** All-time stats for every player (active and retired). */
  playersWithStats: Player[];
  /** Matches (oldest first) with eloChange / eloMultiplier filled in. */
  matchesWithElo: Match[];
  eloSteps: EloStep[];
  /** Lazily computed, cached derived values (per snapshot). */
  memo<T>(name: string, compute: () => T): T;
}

const g = globalThis as unknown as { __kickerStatsCache?: StatsSnapshot };

function currentKey(): string {
  const db = getDb();
  const dataVersion = db.pragma('data_version', { simple: true });
  const totalChanges = (db.prepare('SELECT total_changes() AS c').get() as { c: number }).c;
  return `${dataVersion}:${totalChanges}`;
}

function loadPlayers(): RawPlayer[] {
  const rows = getDb().prepare(`
    SELECT id, firstName, lastName, acronym, status, nickname, imageUrl
    FROM players
    ORDER BY firstName ASC
  `).all() as Array<Record<string, string | null>>;
  return rows.map(row => ({
    id: row.id as string,
    firstName: row.firstName as string,
    lastName: row.lastName as string,
    acronym: row.acronym as string,
    status: (row.status as 'active' | 'retired') || 'active',
    nickname: row.nickname || undefined,
    imageUrl: row.imageUrl || undefined,
  }));
}

function loadMatches(): Match[] {
  const rows = getDb().prepare(`
    SELECT id, team1Player1, team1Player2, team2Player1, team2Player2, team1Score, team2Score, date
    FROM matches
  `).all() as Array<Record<string, string | number>>;
  return sortByDate(rows.map(row => ({
    id: row.id as string,
    team1: [row.team1Player1 as string, row.team1Player2 as string],
    team2: [row.team2Player1 as string, row.team2Player2 as string],
    team1Score: row.team1Score as number,
    team2Score: row.team2Score as number,
    date: row.date as string,
    players: [row.team1Player1, row.team1Player2, row.team2Player1, row.team2Player2] as string[],
  })));
}

export function getStatsSnapshot(): StatsSnapshot {
  const key = currentKey();
  const cached = g.__kickerStatsCache;
  if (cached && cached.key === key) return cached;

  const rawPlayers = loadPlayers();
  const matches = loadMatches();
  const { playersWithStats, matchesWithElo } = calculateStatsAndAchievements(rawPlayers, matches);
  const { steps } = replayElo(rawPlayers.map(p => p.id), matches);
  const memoStore = new Map<string, unknown>();

  const snapshot: StatsSnapshot = {
    key,
    computedAt: new Date().toISOString(),
    rawPlayers,
    matches,
    playersWithStats,
    matchesWithElo,
    eloSteps: steps,
    memo<T>(name: string, compute: () => T): T {
      if (!memoStore.has(name)) memoStore.set(name, compute());
      return memoStore.get(name) as T;
    },
  };
  g.__kickerStatsCache = snapshot;
  return snapshot;
}

/** Seasons (newest first) with champions; recomputed when data changes or a new season starts. */
export function getSeasons(snapshot = getStatsSnapshot()): { seasons: SeasonSummary[]; titles: Record<string, string[]> } {
  const len = getSeasonLengthMonths();
  return snapshot.memo(`seasons:${len}:${seasonForDate(new Date(), len).id}`, () => {
    const seasons = listSeasons(snapshot.rawPlayers, snapshot.matches, new Date(), len);
    return { seasons, titles: seasonTitlesByPlayer(seasons) };
  });
}

/** Adds `seasonTitles` (e.g. ["Q3 2026"]) to player objects that won a season. */
export function withSeasonTitles<T extends { id: string }>(players: T[], snapshot = getStatsSnapshot()): Array<T & { seasonTitles?: string[] }> {
  const { titles } = getSeasons(snapshot);
  return players.map(p => (titles[p.id] ? { ...p, seasonTitles: titles[p.id] } : p));
}
