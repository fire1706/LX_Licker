import { NextResponse } from 'next/server';
import { errorResponse, requireAdmin } from '@/lib/adminGuard';
import { getAuditLog } from '@/lib/audit';

export const dynamic = 'force-dynamic';

// GET /api/admin/audit?limit=100 -> latest admin actions
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const limit = Number(new URL(request.url).searchParams.get('limit')) || 100;
    return NextResponse.json({ entries: getAuditLog(limit) });
  } catch (err) {
    return errorResponse(err);
  }
}
