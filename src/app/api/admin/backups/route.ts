import { NextResponse } from 'next/server';
import { errorResponse, requireAdmin } from '@/lib/adminGuard';
import { backupNow, getDbPaths } from '@/lib/database';
import { checkBackupDir, getBackupStatus, restoreSnapshot } from '@/lib/backups';
import { logAdminAction } from '@/lib/audit';

export const dynamic = 'force-dynamic';

// GET /api/admin/backups -> BACKUP_DIR, last backup time, snapshots
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    return NextResponse.json(getBackupStatus());
  } catch (err) {
    return errorResponse(err);
  }
}

// POST /api/admin/backups { action: 'backup' } | { action: 'restore', name, confirm: true }
export async function POST(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  try {
    if (body?.action === 'backup') {
      if (!getDbPaths().backupDir) return errorResponse('BACKUP_DIR is not configured', 400);
      const dir = checkBackupDir();
      if (!dir.reachable) return errorResponse(`Backup folder unreachable: ${dir.error}`, 503);
      const target = await backupNow();
      if (!target) return errorResponse('Backup failed or another backup is running; check the server log', 500);
      logAdminAction('backup.now', `Manual backup to ${target}`, { target }, request);
      return NextResponse.json({ ok: true, target, status: getBackupStatus() });
    }
    if (body?.action === 'restore') {
      if (typeof body.name !== 'string') return errorResponse('name required', 400);
      if (body.confirm !== true) return errorResponse('Restore must be confirmed', 400);
      const result = restoreSnapshot(body.name);
      logAdminAction(
        'backup.restore',
        `Restored ${result.restoredFrom} (${result.players} players, ${result.matches} matches)`,
        result,
        request
      );
      // Push the restored state to BACKUP_DIR so Drive's kicker.db matches the live DB.
      await backupNow();
      return NextResponse.json({ ok: true, result, status: getBackupStatus() });
    }
    return errorResponse('Unknown action', 400);
  } catch (err) {
    return errorResponse(err);
  }
}
