import { NextResponse } from 'next/server';
import { getNumberSetting } from '@/lib/settings';

export const dynamic = 'force-dynamic';

// GET /api/settings/public -> the few settings the browser needs (no secrets).
export async function GET() {
  return NextResponse.json({
    matchTargetScore: getNumberSetting('MATCH_TARGET_SCORE', 'MATCH_TARGET_SCORE', 11),
  });
}
