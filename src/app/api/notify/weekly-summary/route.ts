import { NextResponse } from 'next/server';
import { isAdminConfigured, isAdminRequest } from '@/lib/adminAuth';
import { getNotifyConfig, messageToText } from '@/lib/notify';
import { computeWeeklySummary, sendWeeklySummary, weeklySummaryMessage } from '@/lib/weeklySummary';

export const dynamic = 'force-dynamic';

/** When an admin password is set, only an unlocked admin browser may use this. */
function forbidden(request: Request) {
  return isAdminConfigured() && !isAdminRequest(request)
    ? NextResponse.json({ error: 'Admin only' }, { status: 403 })
    : null;
}

function publicConfig() {
  const c = getNotifyConfig();
  return {
    configured: !!c.webhookUrl,
    type: c.webhookType,
    weeklyDay: c.weeklyDay,
    weeklyTime: `${String(c.weeklyHour).padStart(2, '0')}:${String(c.weeklyMinute).padStart(2, '0')}`,
  };
}

// GET /api/notify/weekly-summary -> preview the summary without posting it.
export async function GET(request: Request) {
  const denied = forbidden(request);
  if (denied) return denied;
  const summary = computeWeeklySummary();
  const message = weeklySummaryMessage(summary);
  return NextResponse.json({ config: publicConfig(), summary, text: messageToText(message) });
}

// POST /api/notify/weekly-summary -> post the summary to the webhook now (for testing).
export async function POST(request: Request) {
  const denied = forbidden(request);
  if (denied) return denied;
  const { sent, configured, summary, message } = await sendWeeklySummary();
  return NextResponse.json(
    { sent, config: publicConfig(), summary, text: messageToText(message) },
    { status: configured ? (sent ? 200 : 502) : 409 },
  );
}
