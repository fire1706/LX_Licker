import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { closeDb, getDb, getDbPaths, getLastBackupError } from '@/lib/database';

export interface SnapshotInfo {
  name: string;
  /** 'daily' = history/kicker-YYYY-MM-DD.db, 'latest' = BACKUP_DIR/kicker.db, 'pre-restore' = safety copy */
  kind: 'latest' | 'daily' | 'pre-restore';
  location: 'backup' | 'local';
  date: string | null;
  modifiedAt: string;
  size: number;
}

export interface BackupDirCheck {
  configured: boolean;
  /** Folder exists and is writable (false e.g. when Google Drive for desktop is not mounted / signed out). */
  reachable: boolean;
  error: string | null;
  /** Error of the last failed automatic/manual backup, if the last attempt failed. */
  lastBackupError: string | null;
}

export interface BackupStatus {
  backupDir: string | null;
  backupDirCheck: BackupDirCheck;
  dbPath: string;
  dbSize: number | null;
  lastBackupAt: string | null;
  lastBackupAgeSeconds: number | null;
  snapshots: SnapshotInfo[];
}

const DAILY_RE = /^kicker-(\d{4}-\d{2}-\d{2})\.db$/;
const PRE_RESTORE_RE = /^pre-restore-([0-9TZ-]+)\.db$/;

function stat(file: string): fs.Stats | null {
  try { return fs.statSync(file); } catch { return null; }
}

/**
 * Is BACKUP_DIR usable right now? A Google Drive for desktop drive (e.g. H:) disappears
 * when Drive is not running or signed out, or for a process outside the user's session.
 */
export function checkBackupDir(): BackupDirCheck {
  const { backupDir, backupDirError } = getDbPaths();
  const lastBackupError = getLastBackupError();
  if (!backupDir) return { configured: false, reachable: false, error: null, lastBackupError };
  if (backupDirError) return { configured: true, reachable: false, error: backupDirError, lastBackupError };
  try {
    const s = fs.statSync(backupDir);
    if (!s.isDirectory()) return { configured: true, reachable: false, error: 'BACKUP_DIR is not a folder', lastBackupError };
    fs.accessSync(backupDir, fs.constants.W_OK);
    return { configured: true, reachable: true, error: null, lastBackupError };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    const drive = backupDir.match(/^[A-Za-z]:/)?.[0];
    const driveMissing = !!drive && !fs.existsSync(`${drive}\\`);
    const error = driveMissing
      ? `Drive ${drive} is not available. Check that Google Drive for desktop is running and signed in, ` +
        'and that the app runs in your own Windows session (a Windows service cannot see Drive letters).'
      : code === 'ENOENT'
        ? 'Folder not found. Check that it exists and that Google Drive for desktop is running and signed in.'
        : code === 'EACCES' || code === 'EPERM'
          ? 'No write access to the folder'
          : err instanceof Error ? err.message : String(err);
    return { configured: true, reachable: false, error, lastBackupError };
  }
}

/** Time of the last successful copy to BACKUP_DIR (mtime of BACKUP_DIR/kicker.db). */
export function lastBackupTime(): Date | null {
  const { backupDir } = getDbPaths();
  if (!backupDir) return null;
  const s = stat(path.join(backupDir, 'kicker.db'));
  return s ? s.mtime : null;
}

function snapshotFiles(): Array<SnapshotInfo & { fullPath: string }> {
  const { backupDir, dbDir } = getDbPaths();
  const out: Array<SnapshotInfo & { fullPath: string }> = [];
  const add = (fullPath: string, info: Omit<SnapshotInfo, 'modifiedAt' | 'size'>) => {
    const s = stat(fullPath);
    if (s && s.isFile()) out.push({ ...info, fullPath, modifiedAt: s.mtime.toISOString(), size: s.size });
  };

  if (backupDir) {
    add(path.join(backupDir, 'kicker.db'), { name: 'kicker.db', kind: 'latest', location: 'backup', date: null });
    const historyDir = path.join(backupDir, 'history');
    let names: string[] = [];
    try { names = fs.readdirSync(historyDir); } catch {}
    for (const name of names) {
      const daily = name.match(DAILY_RE);
      const pre = name.match(PRE_RESTORE_RE);
      if (daily) add(path.join(historyDir, name), { name: `history/${name}`, kind: 'daily', location: 'backup', date: daily[1] });
      else if (pre) add(path.join(historyDir, name), { name: `history/${name}`, kind: 'pre-restore', location: 'backup', date: null });
    }
  }
  let localNames: string[] = [];
  try { localNames = fs.readdirSync(dbDir); } catch {}
  for (const name of localNames) {
    if (PRE_RESTORE_RE.test(name)) {
      add(path.join(dbDir, name), { name: `local/${name}`, kind: 'pre-restore', location: 'local', date: null });
    }
  }
  return out.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

export function getBackupStatus(): BackupStatus {
  const { backupDir, dbPath } = getDbPaths();
  const last = lastBackupTime();
  return {
    backupDir,
    backupDirCheck: checkBackupDir(),
    dbPath,
    dbSize: stat(dbPath)?.size ?? null,
    lastBackupAt: last ? last.toISOString() : null,
    lastBackupAgeSeconds: last ? Math.round((Date.now() - last.getTime()) / 1000) : null,
    snapshots: snapshotFiles().map(({ fullPath: _fullPath, ...rest }) => rest),
  };
}

/** Resolve a snapshot name from the list (never a free-form path). */
function resolveSnapshot(name: string): string | null {
  const found = snapshotFiles().find(s => s.name === name);
  return found ? found.fullPath : null;
}

function checkDatabaseFile(file: string): { ok: boolean; error?: string; players?: number; matches?: number } {
  let db: Database.Database | null = null;
  try {
    db = new Database(file, { readonly: true, fileMustExist: true });
    const result = db.pragma('integrity_check', { simple: true });
    if (result !== 'ok') return { ok: false, error: `integrity_check: ${String(result)}` };
    const tables = new Set((db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all() as { name: string }[]).map(r => r.name));
    if (!tables.has('players') || !tables.has('matches')) return { ok: false, error: 'Not a Kicker database (players/matches tables missing)' };
    const players = (db.prepare('SELECT COUNT(*) AS c FROM players').get() as { c: number }).c;
    const matches = (db.prepare('SELECT COUNT(*) AS c FROM matches').get() as { c: number }).c;
    return { ok: true, players, matches };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    db?.close();
  }
}

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function removeSidecars(dbFile: string) {
  for (const suffix of ['-wal', '-shm', '-journal']) fs.rmSync(`${dbFile}${suffix}`, { force: true });
}

export interface RestoreResult {
  restoredFrom: string;
  safetyCopy: string;
  safetyCopyInBackupDir: string | null;
  integrity: string;
  players: number;
  matches: number;
}

/**
 * Replace the live database with a snapshot.
 *  1. Validate the snapshot (integrity_check) via a local temp copy.
 *  2. Write a consistent safety copy of the current DB to DB_DIR/pre-restore-<ts>.db
 *     (and to BACKUP_DIR/history when configured).
 *  3. Close the connection, remove -wal/-shm, move the snapshot into place.
 *  4. Reopen and verify with PRAGMA integrity_check; roll back to the safety copy if that fails.
 * Steps 2-4 are synchronous, so no request can write in between.
 * Settings and the audit log are carried over from the current database.
 */
export function restoreSnapshot(name: string): RestoreResult {
  const source = resolveSnapshot(name);
  if (!source) throw new Error(`Snapshot not found: ${name}`);
  const { dbDir, dbPath, backupDir } = getDbPaths();
  const ts = timestamp();

  // 1. Copy the snapshot next to the live DB first (it may be on a slow Drive folder) and check it.
  const incoming = path.join(dbDir, `restore-incoming-${ts}.db`);
  fs.copyFileSync(source, incoming);
  for (const suffix of ['-wal', '-shm']) {
    if (fs.existsSync(source + suffix)) fs.copyFileSync(source + suffix, incoming + suffix);
  }
  const check = checkDatabaseFile(incoming);
  if (!check.ok) {
    fs.rmSync(incoming, { force: true });
    removeSidecars(incoming);
    throw new Error(`Snapshot failed verification: ${check.error}`);
  }
  // Fold any WAL into the file so a single file can be moved into place.
  {
    const tmp = new Database(incoming);
    tmp.pragma('wal_checkpoint(TRUNCATE)');
    tmp.pragma('journal_mode = DELETE');
    tmp.close();
    removeSidecars(incoming);
  }

  // 2. Safety copy of the current database (VACUUM INTO is synchronous and consistent).
  const current = getDb();
  const safetyCopy = path.join(dbDir, `pre-restore-${ts}.db`);
  current.prepare('VACUUM INTO ?').run(safetyCopy);
  let safetyCopyInBackupDir: string | null = null;
  if (backupDir) {
    try {
      const dest = path.join(backupDir, 'history', `pre-restore-${ts}.db`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(safetyCopy, dest);
      safetyCopyInBackupDir = dest;
    } catch (err) {
      console.error('⚠️  Could not copy pre-restore safety copy to BACKUP_DIR:', err);
    }
  }

  // 3. Swap files.
  try { current.pragma('wal_checkpoint(TRUNCATE)'); } catch {}
  closeDb();
  removeSidecars(dbPath);
  fs.renameSync(incoming, dbPath);

  // 4. Reopen, carry over settings + audit log, verify.
  try {
    const db = getDb();
    db.prepare('ATTACH DATABASE ? AS prev').run(safetyCopy);
    try {
      db.exec(`
        INSERT OR REPLACE INTO main.settings (key, value, updatedAt) SELECT key, value, updatedAt FROM prev.settings;
        INSERT OR IGNORE INTO main.audit_log (id, at, action, summary, details, ip) SELECT id, at, action, summary, details, ip FROM prev.audit_log;
      `);
    } finally {
      db.exec('DETACH DATABASE prev');
    }
    const integrity = String(db.pragma('integrity_check', { simple: true }));
    if (integrity !== 'ok') throw new Error(`integrity_check after restore: ${integrity}`);
    const players = (db.prepare('SELECT COUNT(*) AS c FROM players').get() as { c: number }).c;
    const matches = (db.prepare('SELECT COUNT(*) AS c FROM matches').get() as { c: number }).c;
    return { restoredFrom: name, safetyCopy, safetyCopyInBackupDir, integrity, players, matches };
  } catch (err) {
    // Roll back to the safety copy.
    console.error('❌ Restore failed, rolling back:', err);
    closeDb();
    removeSidecars(dbPath);
    fs.copyFileSync(safetyCopy, dbPath);
    getDb();
    throw new Error(`Restore failed and was rolled back: ${err instanceof Error ? err.message : String(err)}`);
  }
}
