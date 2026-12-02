import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

import os from 'os';

/**
 * Turn a WSL-style path (/mnt/c/Foo) into a Windows path (C:/Foo) when running
 * natively on Windows, so the same .env works under Linux/WSL and Windows.
 */
function normalizeDir(dir: string | undefined): string | undefined {
  if (!dir || !dir.trim()) return undefined;
  const trimmed = dir.trim();
  if (process.platform === 'win32') {
    const wsl = trimmed.match(/^\/mnt\/([a-zA-Z])(\/.*)?$/);
    if (wsl) return path.resolve(`${wsl[1].toUpperCase()}:${wsl[2] || '/'}`);
  }
  return path.resolve(trimmed);
}

// Live database: always on a local disk of the PC hosting the app.
const DB_DIR = normalizeDir(process.env.DB_DIR) || path.join(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'kicker.db');

// Optional shared/backup folder, e.g. a Google Drive for desktop folder
// ("G:/My Drive/Kicker"). A consistent copy of the database is written there
// whenever data changes. SQLite must not be written live inside a syncing folder.
//
// BACKUP_DIR may be:
//   - a folder path:                        G:/My Drive/Kicker
//   - a Google Drive folder link:           https://drive.google.com/drive/folders/<id>
//     (found through Drive for desktop's ".shortcut-targets-by-id" folder, which
//     exists for folders shared with you and added to My Drive as a shortcut)
// Google Drive for desktop can change drive letter (H: one day, G: the next), so
// Drive paths are looked up on every drive letter when the configured one is gone.
const BACKUP_DIR_SETTING = process.env.BACKUP_DIR?.trim() || undefined;
const BACKUP_INTERVAL_MS = 30_000;

const DRIVE_FOLDER_LINK = /^https?:\/\/drive\.google\.com\/.*?(?:folders\/|[?&]id=)([A-Za-z0-9_-]{10,})/;
const DRIVE_ROOTS = /^[A-Za-z]:[\\/]+(My Drive|Mon Drive|Shared drives|Drive partagés|\.shortcut-targets-by-id)([\\/].*)?$/i;

function driveLetters(): string[] {
  if (process.platform !== 'win32') return [];
  return 'DEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter(l => fs.existsSync(`${l}:\\`));
}

/** Where backups go right now, or why that can't be determined. Re-evaluated on each call. */
export function resolveBackupDir(): { configured: boolean; dir: string | null; error: string | null } {
  const raw = BACKUP_DIR_SETTING;
  if (!raw) return { configured: false, dir: null, error: null };

  const link = raw.match(DRIVE_FOLDER_LINK);
  if (link) {
    const id = link[1];
    for (const letter of driveLetters()) {
      const byId = `${letter}:\\.shortcut-targets-by-id\\${id}`;
      if (!fs.existsSync(byId)) continue;
      const subdirs = fs.readdirSync(byId, { withFileTypes: true }).filter(d => d.isDirectory());
      if (subdirs.length === 1) return { configured: true, dir: path.join(byId, subdirs[0].name), error: null };
    }
    return {
      configured: true,
      dir: null,
      error:
        'BACKUP_DIR is a Google Drive link, but that folder was not found in Google Drive for desktop. ' +
        'Check that Drive for desktop is running and signed in, and that the folder is added to My Drive ' +
        '(right-click it on drive.google.com → Organise → Add shortcut). Or set BACKUP_DIR to the folder path, e.g. G:/My Drive/Kicker.',
    };
  }
  if (/^https?:\/\//i.test(raw)) {
    return { configured: true, dir: null, error: 'BACKUP_DIR must be a folder path (e.g. G:/My Drive/Kicker) or a Google Drive folder link.' };
  }

  const dir = normalizeDir(raw)!;
  if (!fs.existsSync(dir)) {
    const drivePath = dir.match(DRIVE_ROOTS);
    if (drivePath) {
      const rest = dir.slice(2);
      for (const letter of driveLetters()) {
        const candidate = `${letter}:${rest}`;
        if (fs.existsSync(`${letter}:\\${drivePath[1]}`)) return { configured: true, dir: candidate, error: null };
      }
    }
  }
  return { configured: true, dir, error: null };
}
const DAILY_SNAPSHOTS_TO_KEEP = 30;

// Ensure the data directory exists
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

// First start on a new host PC: restore from the Drive copy if there is one.
if (!fs.existsSync(DB_PATH) && process.env.NEXT_PHASE !== 'phase-production-build') {
  const startupBackupDir = resolveBackupDir().dir;
  const shared = startupBackupDir ? path.join(startupBackupDir, 'kicker.db') : null;
  if (shared && fs.existsSync(shared) && !fs.existsSync(`${shared}-wal`)) {
    fs.copyFileSync(shared, DB_PATH);
    console.log(`📥 Restored database from ${shared}`);
  }
}

// One connection per server process. Next.js bundles each API route separately,
// so the singleton lives on globalThis to be shared by all of them.
const g = globalThis as unknown as {
  __kickerDb?: Database.Database;
  __kickerBackupTimer?: NodeJS.Timeout;
  __kickerLastBackedUpMtime?: number;
  __kickerBackupRunning?: boolean;
  __kickerLastBackupError?: string | null;
  __kickerReadSetting?: (key: string) => string | undefined;
};

// Lets code that must not import the database (see settingsSource.ts) read
// values saved on the admin page.
g.__kickerReadSetting = (key: string) => {
  try {
    const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string | null } | undefined;
    return row?.value ?? undefined;
  } catch {
    return undefined;
  }
};

/** Error message of the last failed backup attempt (null after a success). */
export function getLastBackupError(): string | null {
  return g.__kickerLastBackupError ?? null;
}

/**
 * Paths in use, for the admin page and health check. backupDir is the resolved
 * folder; when it cannot be resolved it is the raw setting and backupDirError says why.
 */
export function getDbPaths() {
  const b = resolveBackupDir();
  return {
    dbDir: DB_DIR,
    dbPath: DB_PATH,
    backupDir: b.dir ?? (b.configured ? BACKUP_DIR_SETTING! : null),
    backupDirError: b.error,
  };
}

/**
 * kicker.db-wal / -shm next to BACKUP_DIR/kicker.db mean a database was used live
 * in that folder (e.g. an older setup). They would be replayed over our clean copy
 * by anyone opening it, so move that old set into history/replaced-<time>/ (kept, not deleted).
 */
function moveAsideLiveFiles(backupDir: string) {
  const base = path.join(backupDir, 'kicker.db');
  if (!fs.existsSync(`${base}-wal`) && !fs.existsSync(`${base}-shm`)) return;
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(backupDir, 'history', `replaced-${ts}`);
  fs.mkdirSync(dest, { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(base + suffix)) fs.renameSync(base + suffix, path.join(dest, `kicker.db${suffix}`));
  }
  console.log(`📦 Moved an older live database found in the backup folder to ${dest}`);
}

export function getDb(): Database.Database {
  if (!g.__kickerDb) {
    const db = new Database(DB_PATH, {
      verbose: process.env.DB_VERBOSE === '1' ? console.log : undefined,
    });
    db.pragma('journal_mode = WAL'); // Better concurrency
    db.pragma('busy_timeout = 5000');
    initializeDatabase(db);
    g.__kickerDb = db;
    startBackupLoop(db);
  }
  return g.__kickerDb;
}

function latestMtime(): number {
  let latest = 0;
  for (const f of [DB_PATH, `${DB_PATH}-wal`]) {
    try { latest = Math.max(latest, fs.statSync(f).mtimeMs); } catch {}
  }
  return latest;
}

/** Write a consistent copy of the live database to BACKUP_DIR. */
export async function backupNow(db: Database.Database = getDb()): Promise<string | null> {
  const resolved = resolveBackupDir();
  if (!resolved.configured || g.__kickerBackupRunning) return null;
  if (!resolved.dir) {
    g.__kickerLastBackupError = resolved.error;
    return null;
  }
  const BACKUP_DIR = resolved.dir;
  g.__kickerBackupRunning = true;
  try {
    const mtime = latestMtime();
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    moveAsideLiveFiles(BACKUP_DIR);
    // Snapshot to a local temp file first, then copy the finished file into the
    // Drive folder in one go, so Drive never uploads a half-written database.
    const tmp = path.join(os.tmpdir(), `kicker-backup-${process.pid}.db`);
    await db.backup(tmp);
    const target = path.join(BACKUP_DIR, 'kicker.db');
    fs.copyFileSync(tmp, target);

    const daily = path.join(BACKUP_DIR, 'history', `kicker-${new Date().toISOString().slice(0, 10)}.db`);
    fs.mkdirSync(path.dirname(daily), { recursive: true });
    fs.copyFileSync(tmp, daily);
    fs.rmSync(tmp, { force: true });
    pruneDailySnapshots(path.dirname(daily));

    g.__kickerLastBackedUpMtime = mtime;
    g.__kickerLastBackupError = null;
    return target;
  } catch (err) {
    console.error('⚠️  Backup to BACKUP_DIR failed:', err);
    g.__kickerLastBackupError = err instanceof Error ? err.message : String(err);
    return null;
  } finally {
    g.__kickerBackupRunning = false;
  }
}

function pruneDailySnapshots(dir: string) {
  const files = fs.readdirSync(dir).filter(f => /^kicker-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
  for (const f of files.slice(0, Math.max(0, files.length - DAILY_SNAPSHOTS_TO_KEEP))) {
    fs.rmSync(path.join(dir, f), { force: true });
  }
}

function startBackupLoop(db: Database.Database) {
  const resolved = resolveBackupDir();
  if (!resolved.configured || g.__kickerBackupTimer) return;
  // Skip during `next build`, which also imports this module.
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  if (resolved.dir) console.log(`☁️  Backing up database to ${resolved.dir} when data changes`);
  else console.error(`⚠️  Backups are off until this is fixed: ${resolved.error}`);
  backupNow(db);
  // Always back up the *current* connection (it changes after a restore).
  g.__kickerBackupTimer = setInterval(() => {
    if (latestMtime() > (g.__kickerLastBackedUpMtime ?? 0)) backupNow(getDb());
  }, BACKUP_INTERVAL_MS);
  g.__kickerBackupTimer.unref();
}

function initializeDatabase(database: Database.Database) {
  // Create tables if they don't exist
  
  // Players table
  database.exec(`
    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY,
      firstName TEXT NOT NULL,
      lastName TEXT NOT NULL,
      acronym TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      wins INTEGER DEFAULT 0,
      losses INTEGER DEFAULT 0,
      goalsFor INTEGER DEFAULT 0,
      goalsAgainst INTEGER DEFAULT 0,
      elo REAL DEFAULT 1200,
      highestElo REAL DEFAULT 1200,
      lowestElo REAL DEFAULT 1200,
      xp INTEGER DEFAULT 0,
      level INTEGER DEFAULT 1,
      longestWinStreak INTEGER DEFAULT 0,
      longestLossStreak INTEGER DEFAULT 0,
      currentWinStreak INTEGER DEFAULT 0,
      currentLossStreak INTEGER DEFAULT 0,
      createdAt TEXT DEFAULT (datetime('now'))
    )
  `);

  // Matches table
  database.exec(`
    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      team1Player1 TEXT NOT NULL,
      team1Player2 TEXT NOT NULL,
      team2Player1 TEXT NOT NULL,
      team2Player2 TEXT NOT NULL,
      team1Score INTEGER NOT NULL,
      team2Score INTEGER NOT NULL,
      date TEXT NOT NULL,
      eloChangeTeam1 REAL,
      eloChangeTeam2 REAL,
      eloMultiplier REAL,
      FOREIGN KEY (team1Player1) REFERENCES players(id),
      FOREIGN KEY (team1Player2) REFERENCES players(id),
      FOREIGN KEY (team2Player1) REFERENCES players(id),
      FOREIGN KEY (team2Player2) REFERENCES players(id)
    )
  `);

  // Achievements table (player_achievements join table)
  database.exec(`
    CREATE TABLE IF NOT EXISTS player_achievements (
      playerId TEXT NOT NULL,
      achievementId TEXT NOT NULL,
      achievementName TEXT NOT NULL,
      achievementDescription TEXT NOT NULL,
      earnedAt TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (playerId, achievementId),
      FOREIGN KEY (playerId) REFERENCES players(id)
    )
  `);

  // Tournaments table
  database.exec(`
    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      createdAt TEXT NOT NULL,
      winner TEXT,
      standingsJson TEXT,
      bracketJson TEXT
    )
  `);

  // Tournament Teams table
  database.exec(`
    CREATE TABLE IF NOT EXISTS tournament_teams (
      id TEXT PRIMARY KEY,
      tournamentId TEXT NOT NULL,
      name TEXT NOT NULL,
      player1 TEXT NOT NULL,
      player2 TEXT NOT NULL,
      elo REAL,
      FOREIGN KEY (tournamentId) REFERENCES tournaments(id),
      FOREIGN KEY (player1) REFERENCES players(id),
      FOREIGN KEY (player2) REFERENCES players(id)
    )
  `);

  // Tournament Matches table
  database.exec(`
    CREATE TABLE IF NOT EXISTS tournament_matches (
      id TEXT PRIMARY KEY,
      tournamentId TEXT NOT NULL,
      round INTEGER,
      roundName TEXT,
      isSecondLeg INTEGER DEFAULT 0,
      isBye INTEGER DEFAULT 0,
      team1Player1 TEXT,
      team1Player2 TEXT,
      team2Player1 TEXT,
      team2Player2 TEXT,
      team1Name TEXT NOT NULL,
      team2Name TEXT NOT NULL,
      team1Score INTEGER DEFAULT 0,
      team2Score INTEGER DEFAULT 0,
      date TEXT NOT NULL,
      isCompleted INTEGER DEFAULT 0,
      createdAt TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (tournamentId) REFERENCES tournaments(id)
    )
  `);

  // Migrations: Add new columns safely (no-op if they already exist)
  try { database.exec(`ALTER TABLE players ADD COLUMN nickname TEXT`); } catch {}
  try { database.exec(`ALTER TABLE players ADD COLUMN imageUrl TEXT`); } catch {}

  // Admin settings (key/value) and audit log of admin actions.
  database.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updatedAt TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      at TEXT NOT NULL,
      action TEXT NOT NULL,
      summary TEXT NOT NULL,
      details TEXT,
      ip TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_audit_log_at ON audit_log(at DESC);
  `);

  // Create indexes for better query performance
  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_matches_date ON matches(date DESC);
    CREATE INDEX IF NOT EXISTS idx_matches_players ON matches(team1Player1, team1Player2, team2Player1, team2Player2);
    CREATE INDEX IF NOT EXISTS idx_tournament_matches_tournament ON tournament_matches(tournamentId);
    CREATE INDEX IF NOT EXISTS idx_tournament_matches_completed ON tournament_matches(isCompleted);
    CREATE INDEX IF NOT EXISTS idx_tournament_teams_tournament ON tournament_teams(tournamentId);
  `);

  console.log('✅ Database initialized successfully');
}

// Helper function to generate unique IDs
export function generateId(): string {
  return crypto.randomUUID();
}

// Close database connection (useful for cleanup)
export function closeDb() {
  if (g.__kickerDb) {
    g.__kickerDb.close();
    g.__kickerDb = undefined;
  }
}

// Re-export for convenient use in API routes.
// A proxy that always forwards to the current connection, so routes keep
// working after an admin restore closes and reopens the database.
export const database: Database.Database = new Proxy({} as Database.Database, {
  get(_target, prop) {
    const db = getDb();
    const value = Reflect.get(db, prop, db);
    return typeof value === 'function' ? value.bind(db) : value;
  },
});
