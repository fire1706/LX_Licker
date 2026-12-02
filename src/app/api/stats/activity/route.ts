import { NextResponse } from 'next/server';
import { format } from 'date-fns';
import { getStatsSnapshot } from '@/lib/statsCache';
import { computeActivity } from '@/lib/statsEngine';

export const dynamic = 'force-dynamic';

// GET /api/stats/activity -> Activity (see statsEngine.ts)
export async function GET() {
  try {
    const snapshot = getStatsSnapshot();
    const now = new Date();
    // "Last 60 days" and "this month" depend on today, so the day is part of the key.
    const activity = snapshot.memo(`activity:${format(now, 'yyyy-MM-dd')}`, () => computeActivity(snapshot.matches, now));
    return NextResponse.json(activity);
  } catch (error) {
    console.error('Error fetching activity stats: ', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
