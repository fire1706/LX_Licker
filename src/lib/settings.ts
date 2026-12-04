import { getDb } from '@/lib/database';

/**
 * App settings editable from /admin, stored in the `settings` table.
 *
 * Lookup order for getSetting(key, envFallback, default):
 *   1. value saved on the admin page (settings table)
 *   2. the environment variable named `envFallback` (e.g. from .env.local)
 *   3. `defaultValue`
 * So code that reads an env var today can switch to getSetting() without any
 * behaviour change until an admin saves a value.
 */
export function getSetting(key: string, envFallback?: string | null, defaultValue?: string): string | undefined {
  try {
    const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string | null } | undefined;
    if (row && row.value !== null && row.value !== '') return row.value;
  } catch {
    // settings table missing (very old DB) -> fall through to env/default
  }
  const envName = envFallback === undefined ? key : envFallback;
  if (envName) {
    const env = process.env[envName];
    if (env !== undefined && env !== '') return env;
  }
  return defaultValue;
}

export function getNumberSetting(key: string, envFallback: string | null | undefined, defaultValue: number): number {
  const raw = getSetting(key, envFallback, String(defaultValue));
  const n = Number(raw);
  return Number.isFinite(n) ? n : defaultValue;
}

/** Save a value; empty string / null removes it (falls back to env/default again). */
export function setSetting(key: string, value: string | null): void {
  const db = getDb();
  if (value === null || value === '') {
    db.prepare('DELETE FROM settings WHERE key = ?').run(key);
  } else {
    db.prepare(`
      INSERT INTO settings (key, value, updatedAt) VALUES (?, ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt
    `).run(key, value);
  }
}

export function getStoredSettings(): Record<string, string> {
  const rows = getDb().prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  return Object.fromEntries(rows.map(r => [r.key, r.value]));
}

export type SettingType = 'number' | 'text' | 'url' | 'select' | 'time';

export interface SettingDefinition {
  key: string;
  label: string;
  description: string;
  type: SettingType;
  defaultValue: string;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  /** Treat as a secret in the UI (webhook URLs contain tokens). */
  secret?: boolean;
}

/** Settings shown on the admin page. The key is also the env var name used as fallback. */
export const SETTING_DEFINITIONS: SettingDefinition[] = [
  {
    key: 'SEASON_LENGTH_MONTHS',
    label: 'Season length (months)',
    description: 'How many months a ranking season lasts.',
    type: 'select',
    defaultValue: '3',
    options: [1, 2, 3, 4, 6, 12].map(n => ({ value: String(n), label: n === 3 ? '3 (quarters)' : n === 12 ? '12 (yearly)' : String(n) })),
  },
  {
    key: 'MATCH_TARGET_SCORE',
    label: 'Match target score',
    description: 'Goals needed to win a match.',
    type: 'number',
    defaultValue: '11',
    min: 1,
    max: 50,
  },
  {
    key: 'NOTIFY_WEBHOOK_URL',
    label: 'Notification webhook URL',
    description: 'Microsoft Teams or Slack incoming webhook for match results and summaries. Leave empty to disable.',
    type: 'url',
    defaultValue: '',
    secret: true,
  },
  {
    key: 'NOTIFY_WEBHOOK_TYPE',
    label: 'Notification webhook type',
    description: 'Message format the webhook expects.',
    type: 'select',
    defaultValue: 'teams',
    options: [
      { value: 'teams', label: 'Microsoft Teams' },
      { value: 'slack', label: 'Slack' },
    ],
  },
  {
    key: 'WEEKLY_SUMMARY_DAY',
    label: 'Weekly summary day',
    description: 'Day the weekly summary is posted to the webhook.',
    type: 'select',
    defaultValue: 'friday',
    options: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'off'].map(d => ({
      value: d,
      label: d === 'off' ? 'Off' : d[0].toUpperCase() + d.slice(1),
    })),
  },
  {
    key: 'PUBLIC_URL',
    label: 'Public link (from anywhere)',
    description:
      'Internet address of this app through a tunnel (e.g. Cloudflare Tunnel), like https://kicker.yourcompany.com. Shown as the "From anywhere" QR code. Leave empty if there is none.',
    type: 'url',
    defaultValue: '',
  },
  {
    key: 'CONNECT_DEFAULT',
    label: 'QR code shown first',
    description:
      'Which way to connect the TV screen, the startup window and the Connect page show first. Auto: the public link if set, else the hotspot when it is on, else the office Wi-Fi.',
    type: 'select',
    defaultValue: 'auto',
    options: [
      { value: 'auto', label: 'Auto' },
      { value: 'public', label: 'From anywhere (public link)' },
      { value: 'hotspot', label: 'PC hotspot' },
      { value: 'wifi', label: 'Office Wi-Fi / network' },
    ],
  },
  {
    key: 'WEEKLY_SUMMARY_TIME',
    label: 'Weekly summary time',
    description: 'Local time (24h, HH:MM) of the weekly summary.',
    type: 'time',
    defaultValue: '16:00',
  },
];

export function validateSetting(def: SettingDefinition, value: string): string | null {
  if (value === '') return null; // clearing is always allowed
  switch (def.type) {
    case 'number': {
      const n = Number(value);
      if (!Number.isInteger(n)) return `${def.label} must be a whole number`;
      if (def.min !== undefined && n < def.min) return `${def.label} must be at least ${def.min}`;
      if (def.max !== undefined && n > def.max) return `${def.label} must be at most ${def.max}`;
      return null;
    }
    case 'url':
      return /^https?:\/\/\S+$/i.test(value) && value.length <= 2000 ? null : `${def.label} must be an http(s) URL`;
    case 'select':
      return def.options?.some(o => o.value === value) ? null : `${def.label}: invalid choice`;
    case 'time':
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? null : `${def.label} must look like 16:00`;
    default:
      return value.length <= 500 ? null : `${def.label} is too long`;
  }
}
