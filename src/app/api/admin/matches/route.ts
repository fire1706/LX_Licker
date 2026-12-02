import { NextResponse } from 'next/server';
import { errorResponse, requireAdmin } from '@/lib/adminGuard';
import { getDb } from '@/lib/database';
import { logAdminAction } from '@/lib/audit';

export const dynamic = 'force-dynamic';

const SELECT = `
  SELECT m.id, m.date, m.team1Score, m.team2Score,
         m.team1Player1, m.team1Player2, m.team2Player1, m.team2Player2,
         COALESCE(p1.firstName || ' ' || p1.lastName, m.team1Player1) AS t1p1,
         COALESCE(p2.firstName || ' ' || p2.lastName, m.team1Player2) AS t1p2,
         COALESCE(p3.firstName || ' ' || p3.lastName, m.team2Player1) AS t2p1,
         COALESCE(p4.firstName || ' ' || p4.lastName, m.team2Player2) AS t2p2
  FROM matches m
  LEFT JOIN players p1 ON p1.id = m.team1Player1
  LEFT JOIN players p2 ON p2.id = m.team1Player2
  LEFT JOIN players p3 ON p3.id = m.team2Player1
  LEFT JOIN players p4 ON p4.id = m.team2Player2
`;

type Row = {
  id: string; date: string; team1Score: number; team2Score: number;
  team1Player1: string; team1Player2: string; team2Player1: string; team2Player2: string;
  t1p1: string; t1p2: string; t2p1: string; t2p2: string;
};

const toDto = (r: Row) => ({
  id: r.id,
  date: r.date,
  team1: [r.t1p1, r.t1p2],
  team2: [r.t2p1, r.t2p2],
  team1Ids: [r.team1Player1, r.team1Player2],
  team2Ids: [r.team2Player1, r.team2Player2],
  team1Score: r.team1Score,
  team2Score: r.team2Score,
});

// GET /api/admin/matches?q=name&limit=50 -> recent matches, optionally filtered by player name or date
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const limit = Math.max(1, Math.min(Number(url.searchParams.get('limit')) || 50, 500));
    const where = q ? `WHERE lower(t1p1 || ' ' || t1p2 || ' ' || t2p1 || ' ' || t2p2 || ' ' || date) LIKE ?` : '';
    const rows = getDb()
      .prepare(`SELECT * FROM (${SELECT}) ${where} ORDER BY date DESC LIMIT ?`)
      .all(...(q ? [`%${q}%`, limit] : [limit])) as Row[];
    return NextResponse.json({ matches: rows.map(toDto) });
  } catch (err) {
    return errorResponse(err);
  }
}

// DELETE /api/admin/matches { id }
export async function DELETE(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const body = await request.json().catch(() => ({}));
    const id = body?.id;
    if (typeof id !== 'string') return errorResponse('id required', 400);
    const db = getDb();
    const row = db.prepare(`${SELECT} WHERE m.id = ?`).get(id) as Row | undefined;
    if (!row) return errorResponse('Match not found', 404);
    db.prepare('DELETE FROM matches WHERE id = ?').run(id);
    const m = toDto(row);
    logAdminAction(
      'match.delete',
      `Deleted match ${m.team1.join(' & ')} ${m.team1Score}-${m.team2Score} ${m.team2.join(' & ')} (${m.date.slice(0, 10)})`,
      { ...m, playerIds: [row.team1Player1, row.team1Player2, row.team2Player1, row.team2Player2] },
      request
    );
    return NextResponse.json({ deleted: true, match: m });
  } catch (err) {
    return errorResponse(err);
  }
}
