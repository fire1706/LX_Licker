/**
 * Server-side tournament helpers (database access). Keeps the API routes thin
 * and lets /api/tv reuse the same tournament loading code.
 */
import { database, generateId } from '@/lib/database';
import type { TournamentMatch, TournamentTeam } from '@/types';
import {
  createDoubleElimBracket,
  dependentNodeIds,
  DoubleElimBracket,
  isDoubleElimBracket,
  resolveBracket,
} from '@/lib/doubleElimination';
import { computeLeagueStandings, teamForPlayers } from '@/lib/tournamentViews';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function rowToTournamentMatch(row: any): TournamentMatch {
  return {
    id: row.id,
    tournamentId: row.tournamentId,
    round: row.round,
    roundName: row.roundName,
    isSecondLeg: row.isSecondLeg === 1,
    isBye: row.isBye === 1,
    team1: row.team1Player1 ? [row.team1Player1, row.team1Player2] : [],
    team2: row.team2Player1 ? [row.team2Player1, row.team2Player2] : [],
    team1Name: row.team1Name,
    team2Name: row.team2Name,
    team1Score: row.team1Score,
    team2Score: row.team2Score,
    date: row.date,
    players: [row.team1Player1, row.team1Player2, row.team2Player1, row.team2Player2].filter(Boolean),
    isCompleted: row.isCompleted === 1,
    createdAt: row.createdAt,
  };
}

function loadTeams(tournamentId: string): TournamentTeam[] {
  return database
    .prepare('SELECT id, name, player1, player2, elo FROM tournament_teams WHERE tournamentId = ?')
    .all(tournamentId) as TournamentTeam[];
}

function loadMatches(tournamentId: string): TournamentMatch[] {
  const rows = database
    .prepare('SELECT * FROM tournament_matches WHERE tournamentId = ? ORDER BY createdAt ASC, round ASC')
    .all(tournamentId);
  return rows.map(rowToTournamentMatch);
}

function parseJson(text: string | null | undefined): unknown {
  if (!text) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}

/** Full tournament as used by the detail page, TV view and kiosk. */
export function getTournamentDetail(tournamentId: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = database.prepare(`
    SELECT id, name, type, status, createdAt, winner, standingsJson, bracketJson
    FROM tournaments WHERE id = ?
  `).get(tournamentId) as any;
  if (!row) return null;
  const teams = loadTeams(tournamentId);
  const matches = loadMatches(tournamentId);
  const bracket = parseJson(row.bracketJson);

  if (isDoubleElimBracket(bracket)) {
    const nodeByMatch = new Map(Object.entries(bracket.matchIds).map(([node, match]) => [match, node]));
    for (const m of matches) m.bracketNodeId = nodeByMatch.get(m.id);
  }

  const { standingsJson: _s, bracketJson: _b, ...rest } = row;
  return {
    ...rest,
    winner: row.winner || undefined,
    teams,
    matchesData: matches,
    // Stored standings are a creation-time snapshot; always derive from results.
    standings: row.type === 'league' ? computeLeagueStandings(teams, matches) : parseJson(row.standingsJson),
    bracket,
  };
}

const INSERT_MATCH = `
  INSERT INTO tournament_matches (
    id, tournamentId, round, roundName, isSecondLeg, isBye,
    team1Player1, team1Player2, team2Player1, team2Player2,
    team1Name, team2Name, team1Score, team2Score, date, isCompleted, createdAt
  ) VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?)`;

/** Save a fresh double-elimination bracket for a newly created tournament (inside a transaction). */
export function initDoubleElim(tournamentId: string, seededTeamIds: string[], bracketReset: boolean) {
  const bracket = createDoubleElimBracket(seededTeamIds, bracketReset);
  database.prepare('UPDATE tournaments SET bracketJson = ? WHERE id = ?').run(JSON.stringify(bracket), tournamentId);
  syncDoubleElim(tournamentId);
}

/**
 * Bring a double-elimination tournament in line with its match results:
 * replay completed matches into the bracket, create rows for newly playable
 * matches, update/delete rows whose participants changed, and set the winner.
 * Idempotent; must run inside a transaction when combined with other writes.
 */
export function syncDoubleElim(tournamentId: string): DoubleElimBracket {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = database.prepare('SELECT id, bracketJson FROM tournaments WHERE id = ?').get(tournamentId) as any;
  if (!row) throw new Error('Tournament not found');
  const stored = parseJson(row.bracketJson);
  if (!isDoubleElimBracket(stored)) throw new Error('Tournament has no double elimination bracket.');

  const teams = loadTeams(tournamentId);
  const teamById = new Map(teams.map(t => [t.id, t]));
  const matchesById = new Map(loadMatches(tournamentId).map(m => [m.id, m]));
  const matchIds = { ...stored.matchIds };

  // Results come from the match rows (the source of truth for scores).
  const results: DoubleElimBracket['results'] = {};
  for (const [nodeId, matchId] of Object.entries(matchIds)) {
    const m = matchesById.get(matchId);
    if (!m) { delete matchIds[nodeId]; continue; }
    if (!m.isCompleted || m.team1Score === m.team2Score) continue;
    const t1 = teamForPlayers(teams, m.team1);
    const t2 = teamForPlayers(teams, m.team2);
    if (!t1 || !t2) continue;
    results[nodeId] = m.team1Score > m.team2Score ? { winner: t1.id, loser: t2.id } : { winner: t2.id, loser: t1.id };
  }

  const bracket = resolveBracket({ ...stored, results, matchIds });
  const now = new Date().toISOString();
  const insert = database.prepare(INSERT_MATCH);
  const updateTeams = database.prepare(`
    UPDATE tournament_matches SET team1Player1 = ?, team1Player2 = ?, team2Player1 = ?, team2Player2 = ?,
      team1Name = ?, team2Name = ?, team1Score = 0, team2Score = 0, isCompleted = 0, round = ?, roundName = ?
    WHERE id = ?`);
  const del = database.prepare('DELETE FROM tournament_matches WHERE id = ?');

  for (const node of bracket.nodes) {
    const needsMatch = node.ready && !node.isBye && !node.isVoid && node.team1 && node.team2;
    const existingId = bracket.matchIds[node.id];
    const existing = existingId ? matchesById.get(existingId) : undefined;
    if (!needsMatch) {
      if (existingId) {
        // Participants no longer known (an earlier result changed): drop the row.
        del.run(existingId);
        delete bracket.matchIds[node.id];
        delete node.matchId;
      }
      continue;
    }
    const t1 = teamById.get(node.team1!)!;
    const t2 = teamById.get(node.team2!)!;
    // Display order: losers-bracket rounds are interleaved after the winners round that feeds them.
    const order = node.side === 'W' ? node.round * 2 - 1 : node.side === 'L' ? node.round + 1 : 100 + node.round;
    if (!existing) {
      const id = generateId();
      insert.run(id, tournamentId, order, node.name, t1.player1, t1.player2, t2.player1, t2.player2, t1.name, t2.name, now, now);
      bracket.matchIds[node.id] = id;
      node.matchId = id;
    } else {
      const sameTeams = teamForPlayers(teams, existing.team1)?.id === t1.id && teamForPlayers(teams, existing.team2)?.id === t2.id;
      if (!sameTeams) {
        updateTeams.run(t1.player1, t1.player2, t2.player1, t2.player2, t1.name, t2.name, order, node.name, existing.id);
      }
    }
  }

  const champion = bracket.champion ? teamById.get(bracket.champion) : undefined;
  database.prepare('UPDATE tournaments SET bracketJson = ?, status = ?, winner = ? WHERE id = ?').run(
    JSON.stringify(bracket),
    champion ? 'completed' : 'active',
    champion ? champion.name : null,
    tournamentId,
  );
  return bracket;
}

/**
 * Before changing a double-elimination match result: refuse if it would change
 * the winner while later matches fed by it have already been played.
 */
export function checkDoubleElimEdit(tournamentId: string, matchId: string, team1Score: number, team2Score: number): string | null {
  if (team1Score === team2Score) return 'Double elimination matches need a winner (no draws).';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = database.prepare('SELECT bracketJson FROM tournaments WHERE id = ?').get(tournamentId) as any;
  const bracket = parseJson(row?.bracketJson);
  if (!isDoubleElimBracket(bracket)) return null;
  const nodeId = Object.entries(bracket.matchIds).find(([, m]) => m === matchId)?.[0];
  if (!nodeId) return null;
  const current = database.prepare('SELECT * FROM tournament_matches WHERE id = ?').get(matchId);
  if (!current) return null;
  const m = rowToTournamentMatch(current);
  if (!m.isCompleted) return null;
  const winnerChanged = (m.team1Score > m.team2Score) !== (team1Score > team2Score);
  if (!winnerChanged) return null;
  const playedLater = dependentNodeIds(bracket, nodeId).some(dep => {
    const depMatch = bracket.matchIds[dep];
    if (!depMatch) return false;
    const r = database.prepare('SELECT isCompleted FROM tournament_matches WHERE id = ?').get(depMatch) as { isCompleted: number } | undefined;
    return r?.isCompleted === 1;
  });
  return playedLater ? 'Later matches depending on this result have already been played. Change those first.' : null;
}
