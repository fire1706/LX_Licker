import { NextResponse } from 'next/server';
import { database } from '@/lib/database';
import { checkDoubleElimEdit, syncDoubleElim } from '@/lib/tournamentServer';

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  try {
    const body = await request.json();
    const { team1Score, team2Score } = body;

    if (!Number.isFinite(Number(team1Score)) || !Number.isFinite(Number(team2Score)) || team1Score < 0 || team2Score < 0) {
      return NextResponse.json({ error: 'Scores must be non-negative numbers.' }, { status: 400 });
    }

    const owner = database
      .prepare('SELECT t.id, t.type FROM tournament_matches m JOIN tournaments t ON t.id = m.tournamentId WHERE m.id = ?')
      .get(params.id) as { id: string; type: string } | undefined;
    if (!owner) {
      return NextResponse.json({ error: 'Match not found' }, { status: 404 });
    }

    if (owner.type === 'double_elimination') {
      const problem = checkDoubleElimEdit(owner.id, params.id, team1Score, team2Score);
      if (problem) return NextResponse.json({ error: problem }, { status: 409 });
    }

    database.transaction(() => {
      database.prepare(`
        UPDATE tournament_matches
        SET team1Score = ?, team2Score = ?, isCompleted = 1
        WHERE id = ?
      `).run(team1Score, team2Score, params.id);
      // Double elimination advances automatically: create the next matches.
      if (owner.type === 'double_elimination') syncDoubleElim(owner.id);
    })();

    const getStmt = database.prepare('SELECT * FROM tournament_matches WHERE id = ?');
    const match = getStmt.get(params.id) as any;

    return NextResponse.json({
      id: match.id,
      team1Score: match.team1Score,
      team2Score: match.team2Score,
      isCompleted: match.isCompleted === 1,
    });
  } catch (error) {
    console.error('Error updating tournament match:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
