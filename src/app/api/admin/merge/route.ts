import { NextResponse } from 'next/server';
import { errorResponse, requireAdmin } from '@/lib/adminGuard';
import { mergePlayers, previewMerge } from '@/lib/mergePlayers';
import { logAdminAction } from '@/lib/audit';

export const dynamic = 'force-dynamic';

// POST /api/admin/merge { keepId, duplicateId, confirm? }
//   confirm !== true -> preview only (nothing changes)
//   confirm === true -> merge in one transaction
export async function POST(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const { keepId, duplicateId, confirm } = body ?? {};
  if (typeof keepId !== 'string' || typeof duplicateId !== 'string') {
    return errorResponse('keepId and duplicateId are required', 400);
  }
  try {
    if (confirm !== true) return NextResponse.json({ preview: previewMerge(keepId, duplicateId) });
    const result = mergePlayers(keepId, duplicateId);
    logAdminAction('player.merge', `Merged ${result.duplicate.name} into ${result.keep.name}`, result, request);
    return NextResponse.json({ merged: true, result });
  } catch (err) {
    return errorResponse(err, 400);
  }
}
