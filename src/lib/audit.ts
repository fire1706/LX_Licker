import crypto from 'crypto';
import { getDb } from '@/lib/database';

export type AuditAction =
  | 'settings.update'
  | 'player.merge'
  | 'player.edit'
  | 'match.delete'
  | 'backup.now'
  | 'backup.restore';

export interface AuditEntry {
  id: string;
  at: string;
  action: AuditAction | string;
  summary: string;
  details: unknown;
  ip: string | null;
}

function clientIp(request?: Request): string | null {
  if (!request) return null;
  const fwd = request.headers.get('x-forwarded-for');
  return (fwd ? fwd.split(',')[0].trim() : request.headers.get('x-real-ip')) || null;
}

/** Record an admin action. Never throws: auditing must not break the action itself. */
export function logAdminAction(action: AuditAction, summary: string, details?: unknown, request?: Request): void {
  try {
    getDb()
      .prepare('INSERT INTO audit_log (id, at, action, summary, details, ip) VALUES (?, ?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), new Date().toISOString(), action, summary, details === undefined ? null : JSON.stringify(details), clientIp(request));
  } catch (err) {
    console.error('⚠️  Could not write audit log entry:', err);
  }
}

export function getAuditLog(limit = 100): AuditEntry[] {
  const rows = getDb()
    .prepare('SELECT id, at, action, summary, details, ip FROM audit_log ORDER BY at DESC LIMIT ?')
    .all(Math.max(1, Math.min(limit, 1000))) as Array<Omit<AuditEntry, 'details'> & { details: string | null }>;
  return rows.map(r => {
    let details: unknown = null;
    try { details = r.details ? JSON.parse(r.details) : null; } catch { details = r.details; }
    return { ...r, details };
  });
}
