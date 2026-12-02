// Runs once when the Next.js server starts (dev, `next start` and server.js).
export async function register() {
  // Written as a positive NEXT_RUNTIME check so the edge bundle drops the import.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NEXT_PHASE === 'phase-production-build') return;
    const { startWeeklySummaryScheduler } = await import('./lib/weeklySummary');
    startWeeklySummaryScheduler();
  }
}
