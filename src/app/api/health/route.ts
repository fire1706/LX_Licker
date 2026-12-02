import fs from 'fs';
import { NextResponse } from 'next/server';
import { getDb, getDbPaths } from '@/lib/database';
import { checkBackupDir, lastBackupTime } from '@/lib/backups';
import pkg from '../../../../package.json';

export const dynamic = 'force-dynamic';

// A backup is written within ~30 s of a change. Flag it as stale when the
// database changed more than 10 minutes after the last successful backup.
const BACKUP_STALE_SECONDS = 10 * 60;

function dbModifiedAt(dbPath: string): number {
  let latest = 0;
  for (const f of [dbPath, `${dbPath}-wal`]) {
    try { latest = Math.max(latest, fs.statSync(f).mtimeMs); } catch {}
  }
  return latest;
}

// GET /api/health -> 200 when the database answers, 503 otherwise.
// Public and cheap, for monitoring / the Windows service wrapper. No secrets or paths.
export async function GET() {
  const started = Date.now();
  let dbOk = false;
  let dbError: string | null = null;
  let players: number | null = null;
  let matches: number | null = null;
  try {
    const db = getDb();
    db.prepare('SELECT 1').get();
    players = (db.prepare('SELECT COUNT(*) AS c FROM players').get() as { c: number }).c;
    matches = (db.prepare('SELECT COUNT(*) AS c FROM matches').get() as { c: number }).c;
    dbOk = true;
  } catch (err) {
    dbError = err instanceof Error ? err.message : String(err);
  }

  const { backupDir, dbPath } = getDbPaths();
  const last = lastBackupTime();
  const ageSeconds = last ? Math.round((Date.now() - last.getTime()) / 1000) : null;
  const dirCheck = checkBackupDir();

  const stale = !!backupDir && (!last || (dbModifiedAt(dbPath) - last.getTime()) / 1000 > BACKUP_STALE_SECONDS);
  const backupProblem = !!backupDir && (!dirCheck.reachable || stale || !!dirCheck.lastBackupError);
  const body = {
    // 'degraded' = app works but backups are not getting through (HTTP 200 still).
    status: !dbOk ? 'error' : backupProblem ? 'degraded' : 'ok',
    version: pkg.version,
    uptimeSeconds: Math.round(process.uptime()),
    startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
    node: process.version,
    db: { ok: dbOk, error: dbError, players, matches, responseMs: Date.now() - started },
    backup: {
      configured: !!backupDir,
      reachable: dirCheck.reachable,
      error: dirCheck.error ?? (dirCheck.lastBackupError ? 'The last backup attempt failed (details on the admin page)' : null),
      lastBackupAt: last ? last.toISOString() : null,
      ageSeconds,
      stale,
    },
  };
  return NextResponse.json(body, { status: dbOk ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
