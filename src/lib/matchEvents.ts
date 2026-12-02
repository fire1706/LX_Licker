/**
 * Server-side: what changed for the four players of a just-saved match
 * (ELO, level-ups, new achievements, win streaks started/broken).
 *
 * Works by computing the stats before and after the match with the app's own
 * stats engine (calculateStatsAndAchievements) and diffing them.
 */
import type Database from 'better-sqlite3';
import { calculateStatsAndAchievements } from '@/lib/calculateStats';
import { winProbability } from '@/lib/winProbability';
import type { Match, Player } from '@/types';

type RawPlayer = Parameters<typeof calculateStatsAndAchievements>[0][number];

export type MatchEvent =
  | { type: 'levelUp'; playerId: string; name: string; from: number; to: number }
  | { type: 'achievement'; playerId: string; name: string; achievementId: string; achievementName: string; description: string }
  | { type: 'streakBroken'; playerId: string; name: string; streak: number; brokenBy: string[] }
  | { type: 'winStreak'; playerId: string; name: string; streak: number }
  | { type: 'upset'; winners: string[]; winProbability: number };

export interface MatchPlayerDelta {
  id: string;
  name: string;
  team: 1 | 2;
  won: boolean;
  eloBefore: number;
  eloAfter: number;
  levelBefore: number;
  levelAfter: number;
}

export interface MatchOutcome {
  match: Match;
  /** Win probability of team1/team2 before the match was played. */
  winProbability: { team1: number; team2: number };
  players: MatchPlayerDelta[];
  events: MatchEvent[];
  /** Display names, winners first: "Alice & Bob". */
  winnerNames: string[];
  loserNames: string[];
}

/** Win streak lengths worth shouting about. */
const STREAK_MILESTONES = new Set([3, 5, 7, 10, 15, 20, 25, 30, 40, 50]);
/** Only breaking a streak at least this long is celebrated. */
const MIN_STREAK_TO_BREAK = 3;
/** The winners had at most this chance: call it an upset. */
const UPSET_THRESHOLD = 0.35;

export function loadRawPlayers(db: Database.Database): RawPlayer[] {
  const rows = db.prepare(
    'SELECT id, firstName, lastName, acronym, status, nickname, imageUrl FROM players',
  ).all() as any[];
  return rows.map((r) => ({
    id: r.id,
    firstName: r.firstName,
    lastName: r.lastName,
    acronym: r.acronym,
    status: r.status || 'active',
    nickname: r.nickname || undefined,
    imageUrl: r.imageUrl || undefined,
  }));
}

export function loadMatches(db: Database.Database): Match[] {
  const rows = db.prepare(
    `SELECT id, team1Player1, team1Player2, team2Player1, team2Player2, team1Score, team2Score, date
     FROM matches ORDER BY date ASC`,
  ).all() as any[];
  return rows.map((r) => ({
    id: r.id,
    team1: [r.team1Player1, r.team1Player2],
    team2: [r.team2Player1, r.team2Player2],
    team1Score: r.team1Score,
    team2Score: r.team2Score,
    date: r.date,
    players: [r.team1Player1, r.team1Player2, r.team2Player1, r.team2Player2],
  }));
}

/** First name, plus last-name initial when another player shares the first name. */
export function displayName(player: Pick<Player, 'id' | 'firstName' | 'lastName'> | undefined, all: Array<Pick<Player, 'id' | 'firstName'>>): string {
  if (!player) return 'Unknown';
  const clash = all.some((p) => p.id !== player.id && p.firstName === player.firstName);
  return clash && player.lastName ? `${player.firstName} ${player.lastName[0]}.` : player.firstName;
}

/** Cloning keeps calculateStats from mutating the shared match objects. */
const clone = (ms: Match[]) => ms.map((m) => ({ ...m }));

export function computeMatchOutcome(rawPlayers: RawPlayer[], previousMatches: Match[], match: Match): MatchOutcome {
  const before = calculateStatsAndAchievements(rawPlayers, clone(previousMatches)).playersWithStats;
  const after = calculateStatsAndAchievements(rawPlayers, [...clone(previousMatches), { ...match }]).playersWithStats;
  const beforeById = new Map(before.map((p) => [p.id, p]));
  const afterById = new Map(after.map((p) => [p.id, p]));
  const name = (id: string) => displayName(afterById.get(id), after);

  const team1Won = match.team1Score > match.team2Score;
  const winnerIds = team1Won ? match.team1 : match.team2;
  const loserIds = team1Won ? match.team2 : match.team1;
  const winnerNames = winnerIds.map(name);
  const loserNames = loserIds.map(name);

  const prob = winProbability(
    match.team1.map((id) => beforeById.get(id)?.elo),
    match.team2.map((id) => beforeById.get(id)?.elo),
  );

  const players: MatchPlayerDelta[] = [];
  const events: MatchEvent[] = [];

  const winnersChance = team1Won ? prob.team1 : prob.team2;
  if (winnersChance <= UPSET_THRESHOLD) {
    events.push({ type: 'upset', winners: winnerNames, winProbability: winnersChance });
  }

  for (const id of match.players) {
    const b = beforeById.get(id);
    const a = afterById.get(id);
    if (!b || !a) continue;
    const team: 1 | 2 = match.team1.includes(id) ? 1 : 2;
    const won = winnerIds.includes(id);
    players.push({
      id, name: name(id), team, won,
      eloBefore: b.elo, eloAfter: a.elo,
      levelBefore: b.level, levelAfter: a.level,
    });

    if (a.level > b.level) events.push({ type: 'levelUp', playerId: id, name: name(id), from: b.level, to: a.level });

    const had = new Set(b.achievements.map((x) => x.id));
    for (const ach of a.achievements) {
      if (!had.has(ach.id)) {
        events.push({
          type: 'achievement', playerId: id, name: name(id),
          achievementId: ach.id, achievementName: ach.name, description: ach.description,
        });
      }
    }

    if (!won && b.currentWinStreak >= MIN_STREAK_TO_BREAK) {
      events.push({ type: 'streakBroken', playerId: id, name: name(id), streak: b.currentWinStreak, brokenBy: winnerNames });
    }
    if (won && STREAK_MILESTONES.has(a.currentWinStreak)) {
      events.push({ type: 'winStreak', playerId: id, name: name(id), streak: a.currentWinStreak });
    }
  }

  return { match, winProbability: prob, players, events, winnerNames, loserNames };
}

/** One line per event, for chat notifications. Achievements of the same name are grouped. */
export function describeEvents(events: MatchEvent[]): string[] {
  const lines: string[] = [];
  const achievementsByName = new Map<string, string[]>();
  for (const e of events) {
    switch (e.type) {
      case 'upset':
        lines.push(`😮 Upset! ${e.winners.join(' & ')} had only a ${Math.round(e.winProbability * 100)}% chance`);
        break;
      case 'streakBroken':
        lines.push(`💥 ${e.brokenBy.join(' & ')} ended ${e.name}'s ${e.streak}-game win streak`);
        break;
      case 'winStreak':
        lines.push(`🔥 ${e.name} is on a ${e.streak}-game win streak`);
        break;
      case 'levelUp':
        lines.push(`⬆️ ${e.name} reached level ${e.to}`);
        break;
      case 'achievement': {
        const list = achievementsByName.get(e.achievementName) ?? [];
        list.push(e.name);
        achievementsByName.set(e.achievementName, list);
        break;
      }
    }
  }
  achievementsByName.forEach((names, ach) => {
    lines.push(`🏅 ${names.join(' & ')} unlocked “${ach}”`);
  });
  return lines;
}
