import { NextResponse } from 'next/server';
import { errorResponse, requireAdmin } from '@/lib/adminGuard';
import { SETTING_DEFINITIONS, getStoredSettings, setSetting, validateSetting } from '@/lib/settings';
import { logAdminAction } from '@/lib/audit';
import { getDb } from '@/lib/database';

export const dynamic = 'force-dynamic';

function describe() {
  const stored = getStoredSettings();
  return SETTING_DEFINITIONS.map(def => {
    const saved = stored[def.key];
    const env = process.env[def.key];
    const source = saved ? 'admin' : env ? 'env' : 'default';
    const effective = saved || env || def.defaultValue;
    return { ...def, saved: saved ?? '', envValue: env ?? '', effective, source };
  });
}

// GET /api/admin/settings -> definitions + saved / env / effective values
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    return NextResponse.json({ settings: describe() });
  } catch (err) {
    return errorResponse(err);
  }
}

// PUT /api/admin/settings { values: { KEY: "value" | "" } }  ("" = clear, fall back to env/default)
export async function PUT(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const body = await request.json().catch(() => ({}));
    const values = body?.values;
    if (!values || typeof values !== 'object') return errorResponse('values object required', 400);

    const stored = getStoredSettings();
    const changes: Array<{ key: string; from: string | null; to: string | null }> = [];
    for (const [key, raw] of Object.entries(values)) {
      const def = SETTING_DEFINITIONS.find(d => d.key === key);
      if (!def) return errorResponse(`Unknown setting: ${key}`, 400);
      const value = typeof raw === 'string' ? raw.trim() : raw == null ? '' : String(raw);
      const problem = validateSetting(def, value);
      if (problem) return errorResponse(problem, 400);
      const before = stored[key] ?? null;
      const after = value === '' ? null : value;
      if (before !== after) changes.push({ key, from: before, to: after });
    }

    getDb().transaction(() => {
      for (const c of changes) setSetting(c.key, c.to);
    })();

    if (changes.length > 0) {
      const secret = new Set(SETTING_DEFINITIONS.filter(d => d.secret).map(d => d.key));
      const mask = (key: string, v: string | null) => (v && secret.has(key) ? `${v.slice(0, 24)}…` : v);
      logAdminAction(
        'settings.update',
        `Changed ${changes.map(c => c.key).join(', ')}`,
        changes.map(c => ({ key: c.key, from: mask(c.key, c.from), to: mask(c.key, c.to) })),
        request
      );
    }
    return NextResponse.json({ settings: describe(), changed: changes.length });
  } catch (err) {
    return errorResponse(err);
  }
}
