import { NextResponse } from 'next/server';
import { getStatsSnapshot } from '@/lib/statsCache';
import { computeRecords } from '@/lib/statsEngine';

export const dynamic = 'force-dynamic';

// GET /api/stats/records -> Records (see statsEngine.ts)
export async function GET() {
  try {
    const snapshot = getStatsSnapshot();
    const records = snapshot.memo('records', () =>
      computeRecords(snapshot.playersWithStats, snapshot.matches, snapshot.eloSteps));
    return NextResponse.json(records);
  } catch (error) {
    console.error('Error fetching records: ', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
