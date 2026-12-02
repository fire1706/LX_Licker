/**
 * Weekly summary (matches played, top ELO movers, player of the week) posted to
 * the notification webhook, plus the tiny in-process scheduler that posts it.
 *
 * The scheduler is started from src/instrumentation.ts (and, as a fallback, on
 * the first saved match). It lives on globalThis so the separate Next.js route
 * bundles never start it twice, and it does nothing during `next build` or when
 * no webhook is configured. The last sent slot is stored in the database so a
 * restart does not post the same summary again.
 */
import { getDb } from '@/lib/database';
import { calculateStatsAndAchievements } from '@/lib/calculateStats';
import { displayName, loadMatches, loadRawPlayers } from '@/lib/matchEvents';
import { ChatMessage, getNotifyConfig, NotifyConfig, sendNotification } from '@/lib/notify';

export interface WeeklyMover {
  id: string;
  name: string;
  eloChange: number;
  wins: number;
  losses: number;
}

export interface WeeklySummary {
  from: string;
  to: string;
  matchesPlayed: number;
  playersActive: number;
  topMovers: WeeklyMover[];
  biggestDrop: WeeklyMover | null;
  playerOfTheWeek: WeeklyMover | null;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** Minimum matches in the week to be player of the week (relaxed if nobody qualifies). */
const POTW_MIN_MATCHES = 3;

export function computeWeeklySummary(now: Date = new Date()): WeeklySummary {
  const db = getDb();
  const rawPlayers = loadRawPlayers(db);
  const all = loadMatches(db).filter((m) => new Date(m.date) <= now);
  const start = new Date(now.getTime() - WEEK_MS);
  const before = all.filter((m) => new Date(m.date) < start);
  const week = all.filter((m) => new Date(m.date) >= start);

  const statsBefore = calculateStatsAndAchievements(rawPlayers, before.map((m) => ({ ...m }))).playersWithStats;
  const statsAfter = calculateStatsAndAchievements(rawPlayers, all.map((m) => ({ ...m }))).playersWithStats;
  const beforeById = new Map(statsBefore.map((p) => [p.id, p]));

  const record = new Map<string, { wins: number; losses: number }>();
  for (const m of week) {
    const t1Won = m.team1Score > m.team2Score;
    for (const id of m.players) {
      const r = record.get(id) ?? { wins: 0, losses: 0 };
      if (m.team1.includes(id) === t1Won) r.wins++; else r.losses++;
      record.set(id, r);
    }
  }

  const movers: WeeklyMover[] = statsAfter
    .filter((p) => record.has(p.id))
    .map((p) => ({
      id: p.id,
      name: displayName(p, statsAfter),
      eloChange: p.elo - (beforeById.get(p.id)?.elo ?? 1200),
      ...record.get(p.id)!,
    }))
    .sort((a, b) => b.eloChange - a.eloChange);

  const qualified = movers.filter((m) => m.wins + m.losses >= POTW_MIN_MATCHES);
  const pool = qualified.length ? qualified : movers;
  const playerOfTheWeek = pool.length
    ? [...pool].sort((a, b) => b.eloChange - a.eloChange || b.wins - a.wins)[0]
    : null;
  const lowest = movers[movers.length - 1];

  return {
    from: start.toISOString(),
    to: now.toISOString(),
    matchesPlayed: week.length,
    playersActive: movers.length,
    topMovers: movers.filter((m) => m.eloChange > 0).slice(0, 3),
    biggestDrop: lowest && lowest.eloChange < 0 ? lowest : null,
    playerOfTheWeek: playerOfTheWeek && playerOfTheWeek.eloChange > 0 ? playerOfTheWeek : null,
  };
}

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(Math.round(n))}`;
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export function weeklySummaryMessage(s: WeeklySummary): ChatMessage {
  const title = `📊 Weekly kicker summary (${shortDate(s.from)} – ${shortDate(s.to)})`;
  if (s.matchesPlayed === 0) {
    return { title, lines: ['No matches this week. The table misses you! ⚽'] };
  }
  const lines = [
    `${s.matchesPlayed} match${s.matchesPlayed === 1 ? '' : 'es'} played by ${s.playersActive} player${s.playersActive === 1 ? '' : 's'}`,
  ];
  if (s.playerOfTheWeek) {
    const p = s.playerOfTheWeek;
    lines.push(`⭐ Player of the week: ${p.name} (${signed(p.eloChange)} ELO, ${p.wins}–${p.losses})`);
  }
  if (s.topMovers.length) {
    lines.push(`📈 Top movers: ${s.topMovers.map((m) => `${m.name} ${signed(m.eloChange)}`).join(' · ')}`);
  }
  if (s.biggestDrop) {
    lines.push(`📉 Biggest drop: ${s.biggestDrop.name} ${signed(s.biggestDrop.eloChange)}`);
  }
  return { title, lines };
}

/** Compute and post the weekly summary now. */
export async function sendWeeklySummary(now: Date = new Date(), config: NotifyConfig = getNotifyConfig()) {
  const summary = computeWeeklySummary(now);
  const message = weeklySummaryMessage(summary);
  const sent = config.webhookUrl ? await sendNotification(message, config) : false;
  return { sent, configured: !!config.webhookUrl, summary, message };
}

// ---------------------------------------------------------------- scheduler

/** Post a missed summary at most this long after its slot (e.g. the PC was off). */
const CATCH_UP_MS = 6 * 60 * 60 * 1000;
const TICK_MS = 60 * 1000;
const STATE_KEY = 'weeklySummaryLastSlot';

/** Most recent scheduled slot at or before `now` (local time), or null if disabled. */
export function latestSlot(now: Date, day: number | null, hour: number, minute: number): Date | null {
  if (day === null) return null;
  const slot = new Date(now);
  slot.setHours(hour, minute, 0, 0);
  slot.setDate(slot.getDate() - ((slot.getDay() - day + 7) % 7));
  if (slot > now) slot.setDate(slot.getDate() - 7);
  return slot;
}

function readState(key: string): string | null {
  const db = getDb();
  db.exec('CREATE TABLE IF NOT EXISTS notify_state (key TEXT PRIMARY KEY, value TEXT)');
  const row = db.prepare('SELECT value FROM notify_state WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

function writeState(key: string, value: string) {
  const db = getDb();
  db.exec('CREATE TABLE IF NOT EXISTS notify_state (key TEXT PRIMARY KEY, value TEXT)');
  db.prepare('INSERT OR REPLACE INTO notify_state (key, value) VALUES (?, ?)').run(key, value);
}

async function tick() {
  const config = getNotifyConfig();
  if (!config.webhookUrl) return;
  const now = new Date();
  const slot = latestSlot(now, config.weeklyDay, config.weeklyHour, config.weeklyMinute);
  if (!slot || now.getTime() - slot.getTime() > CATCH_UP_MS) return;
  const slotKey = slot.toISOString();
  if (readState(STATE_KEY) === slotKey) return;
  writeState(STATE_KEY, slotKey); // claim the slot first: never post twice
  const { sent } = await sendWeeklySummary(now, config);
  console.log(`[notify] weekly summary for ${slotKey} ${sent ? 'posted' : 'could not be posted'}`);
}

const g = globalThis as unknown as { __kickerWeeklyScheduler?: NodeJS.Timeout };

export function isBuildPhase(): boolean {
  return process.env.NEXT_PHASE === 'phase-production-build';
}

/** Start the weekly summary scheduler once per server process. */
export function startWeeklySummaryScheduler(): void {
  if (g.__kickerWeeklyScheduler || isBuildPhase()) return;
  const run = () => { tick().catch((e) => console.error('[notify] weekly scheduler error', e)); };
  g.__kickerWeeklyScheduler = setInterval(run, TICK_MS);
  g.__kickerWeeklyScheduler.unref?.();
  setTimeout(run, 5_000).unref?.();
}
