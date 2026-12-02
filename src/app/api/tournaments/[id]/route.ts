import { NextResponse } from 'next/server';
import { database } from '@/lib/database';
import { getTournamentDetail } from '@/lib/tournamentServer';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const tournament = getTournamentDetail(params.id);
    if (!tournament) {
      return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
    }
    return NextResponse.json(tournament);
  } catch (error) {
    console.error('Error fetching tournament:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const transaction = database.transaction(() => {
      database.prepare('DELETE FROM tournament_matches WHERE tournamentId = ?').run(params.id);
      database.prepare('DELETE FROM tournament_teams WHERE tournamentId = ?').run(params.id);
      database.prepare('DELETE FROM tournaments WHERE id = ?').run(params.id);
    });
    
    transaction();
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Error deleting tournament:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
