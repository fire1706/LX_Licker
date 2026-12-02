import { getDb } from '@/lib/database';

type Db = ReturnType<typeof getDb>;

export interface MergeChange {
  table: string;
  column: string;
  rows: number;
}

export interface MergePreview {
  keep: { id: string; name: string };
  duplicate: { id: string; name: string };
  changes: MergeChange[];
  achievementsMoved: number;
  achievementsDropped: number;
  tournamentsJsonUpdated: number;
  conflicts: string[];
  canMerge: boolean;
}

const MATCH_COLS = ['team1Player1', 'team1Player2', 'team2Player1', 'team2Player2'];

function quoteIdent(name: string) {
  return `"${name.replace(/"/g, '""')}"`;
}

function playerName(db: Db, id: string): string | null {
  const row = db.prepare('SELECT firstName, lastName, acronym FROM players WHERE id = ?').get(id) as
    | { firstName: string; lastName: string; acronym: string }
    | undefined;
  return row ? `${row.firstName} ${row.lastName} (${row.acronym})` : null;
}

function tableExists(db: Db, table: string): boolean {
  return !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?`).get(table);
}

/**
 * Every (table, column) that holds a player id: the known ones plus any column
 * declared as a foreign key to players(id) (so tables added later are covered).
 */
function playerColumns(db: Db): Array<{ table: string; column: string }> {
  const cols = new Map<string, { table: string; column: string }>();
  const add = (table: string, column: string) => cols.set(`${table}.${column}`, { table, column });

  for (const c of MATCH_COLS) add('matches', c);
  if (tableExists(db, 'tournament_teams')) { add('tournament_teams', 'player1'); add('tournament_teams', 'player2'); }
  if (tableExists(db, 'tournament_matches')) for (const c of MATCH_COLS) add('tournament_matches', c);

  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`).all() as { name: string }[];
  for (const { name } of tables) {
    const fks = db.prepare(`PRAGMA foreign_key_list(${quoteIdent(name)})`).all() as Array<{ table: string; from: string; to: string | null }>;
    for (const fk of fks) {
      if (fk.table === 'players' && (fk.to === 'id' || fk.to === null)) add(name, fk.from);
    }
  }
  cols.delete('player_achievements.playerId'); // handled separately (primary key conflicts)
  return Array.from(cols.values());
}

function conflictsFor(db: Db, keepId: string, dupId: string): string[] {
  const conflicts: string[] = [];
  const inRow = (cols: string[]) => {
    const anyOf = `(${cols.map(c => quoteIdent(c)).join(', ')})`;
    return `? IN ${anyOf} AND ? IN ${anyOf}`;
  };
  const both = db.prepare(`SELECT COUNT(*) AS c FROM matches WHERE ${inRow(MATCH_COLS)}`).get(keepId, dupId) as { c: number };
  if (both.c > 0) conflicts.push(`Both players played in the same match (${both.c} match${both.c === 1 ? '' : 'es'}).`);
  if (tableExists(db, 'tournament_matches')) {
    const t = db.prepare(`SELECT COUNT(*) AS c FROM tournament_matches WHERE ${inRow(MATCH_COLS)}`).get(keepId, dupId) as { c: number };
    if (t.c > 0) conflicts.push(`Both players are in the same tournament match (${t.c}).`);
  }
  if (tableExists(db, 'tournament_teams')) {
    const t = db.prepare(`SELECT COUNT(*) AS c FROM tournament_teams WHERE ${inRow(['player1', 'player2'])}`).get(keepId, dupId) as { c: number };
    if (t.c > 0) conflicts.push(`Both players are on the same tournament team (${t.c}).`);
  }
  return conflicts;
}

export function previewMerge(keepId: string, dupId: string): MergePreview {
  const db = getDb();
  if (keepId === dupId) throw new Error('Pick two different players');
  const keepName = playerName(db, keepId);
  const dupName = playerName(db, dupId);
  if (!keepName) throw new Error('Player to keep not found');
  if (!dupName) throw new Error('Duplicate player not found');

  const changes: MergeChange[] = [];
  for (const { table, column } of playerColumns(db)) {
    const { c } = db.prepare(`SELECT COUNT(*) AS c FROM ${quoteIdent(table)} WHERE ${quoteIdent(column)} = ?`).get(dupId) as { c: number };
    if (c > 0) changes.push({ table, column, rows: c });
  }

  const dupAch = db.prepare('SELECT achievementId FROM player_achievements WHERE playerId = ?').all(dupId) as { achievementId: string }[];
  const keepAch = new Set((db.prepare('SELECT achievementId FROM player_achievements WHERE playerId = ?').all(keepId) as { achievementId: string }[]).map(a => a.achievementId));
  const achievementsDropped = dupAch.filter(a => keepAch.has(a.achievementId)).length;

  const tournamentsJsonUpdated = tableExists(db, 'tournaments')
    ? (db.prepare(`SELECT COUNT(*) AS c FROM tournaments WHERE instr(COALESCE(standingsJson,'') || COALESCE(bracketJson,'') || COALESCE(winner,''), ?) > 0`).get(dupId) as { c: number }).c
    : 0;

  const conflicts = conflictsFor(db, keepId, dupId);
  return {
    keep: { id: keepId, name: keepName },
    duplicate: { id: dupId, name: dupName },
    changes,
    achievementsMoved: dupAch.length - achievementsDropped,
    achievementsDropped,
    tournamentsJsonUpdated,
    conflicts,
    canMerge: conflicts.length === 0,
  };
}

/** Reassign everything from dupId to keepId and delete dupId, in one transaction. */
export function mergePlayers(keepId: string, dupId: string): MergePreview {
  const db = getDb();
  const run = db.transaction(() => {
    // Re-check inside the transaction so nothing changed since the preview.
    const preview = previewMerge(keepId, dupId);
    if (!preview.canMerge) throw new Error(`Cannot merge: ${preview.conflicts.join(' ')}`);

    for (const { table, column } of playerColumns(db)) {
      db.prepare(`UPDATE ${quoteIdent(table)} SET ${quoteIdent(column)} = ? WHERE ${quoteIdent(column)} = ?`).run(keepId, dupId);
    }

    // Achievements: move the ones the kept player doesn't have; for shared ones keep the earliest date.
    db.prepare(`
      UPDATE player_achievements AS k
      SET earnedAt = d.earnedAt
      FROM player_achievements AS d
      WHERE k.playerId = ? AND d.playerId = ? AND d.achievementId = k.achievementId
        AND d.earnedAt IS NOT NULL AND (k.earnedAt IS NULL OR d.earnedAt < k.earnedAt)
    `).run(keepId, dupId);
    db.prepare('UPDATE OR IGNORE player_achievements SET playerId = ? WHERE playerId = ?').run(keepId, dupId);
    db.prepare('DELETE FROM player_achievements WHERE playerId = ?').run(dupId);

    // Tournament JSON blobs may embed player ids (UUIDs, so a plain replace is safe).
    if (tableExists(db, 'tournaments')) {
      db.prepare(`
        UPDATE tournaments SET
          standingsJson = replace(standingsJson, @dup, @keep),
          bracketJson = replace(bracketJson, @dup, @keep),
          winner = replace(winner, @dup, @keep)
        WHERE instr(COALESCE(standingsJson,'') || COALESCE(bracketJson,'') || COALESCE(winner,''), @dup) > 0
      `).run({ dup: dupId, keep: keepId });
    }

    const del = db.prepare('DELETE FROM players WHERE id = ?').run(dupId);
    if (del.changes !== 1) throw new Error('Duplicate player could not be deleted');
    return preview;
  });
  return run();
}
