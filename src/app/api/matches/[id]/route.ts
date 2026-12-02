'use server';

import { NextResponse } from 'next/server';
import { database } from '@/lib/database';
import { Match, EditableMatchData } from '@/types';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const stmt = database.prepare(`
      SELECT 
        id, team1Player1, team1Player2, team2Player1, team2Player2,
        team1Score, team2Score, date, eloChangeTeam1, eloChangeTeam2, eloMultiplier
      FROM matches
      WHERE id = ?
    `);
    
    const row = stmt.get(params.id) as any;

    if (row) {
      const match: Match = {
        id: row.id,
        team1: [row.team1Player1, row.team1Player2],
        team2: [row.team2Player1, row.team2Player2],
        team1Score: row.team1Score,
        team2Score: row.team2Score,
        date: row.date,
        players: [row.team1Player1, row.team1Player2, row.team2Player1, row.team2Player2],
        eloChange: row.eloChangeTeam1 && row.eloChangeTeam2 ? {
          team1: row.eloChangeTeam1,
          team2: row.eloChangeTeam2,
        } : undefined,
        eloMultiplier: row.eloMultiplier || undefined,
      };
      return NextResponse.json(match);
    } else {
      return NextResponse.json({ error: 'Match not found' }, { status: 404 });
    }
  } catch (error) {
    console.error("Error fetching match: ", error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: "Internal Server Error", details: errorMessage }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const matchData: EditableMatchData = await request.json();
    const { id, ...dataToUpdate } = matchData;
    
    const stmt = database.prepare(`
      UPDATE matches 
      SET team1Player1 = ?, team1Player2 = ?, team2Player1 = ?, team2Player2 = ?,
          team1Score = ?, team2Score = ?
      WHERE id = ?
    `);
    
    const result = stmt.run(
      dataToUpdate.team1[0],
      dataToUpdate.team1[1],
      dataToUpdate.team2[0],
      dataToUpdate.team2[1],
      dataToUpdate.team1Score,
      dataToUpdate.team2Score,
      params.id
    );

    if (result.changes === 0) {
      return NextResponse.json({ error: 'Match not found' }, { status: 404 });
    }

    // Fetch updated match
    const getStmt = database.prepare(`
      SELECT id, team1Player1, team1Player2, team2Player1, team2Player2,
             team1Score, team2Score, date, eloChangeTeam1, eloChangeTeam2, eloMultiplier
      FROM matches WHERE id = ?
    `);
    
    const row = getStmt.get(params.id) as any;
    
    const updatedMatch: Match = {
      id: row.id,
      team1: [row.team1Player1, row.team1Player2],
      team2: [row.team2Player1, row.team2Player2],
      team1Score: row.team1Score,
      team2Score: row.team2Score,
      date: row.date,
      players: [row.team1Player1, row.team1Player2, row.team2Player1, row.team2Player2],
      eloChange: row.eloChangeTeam1 && row.eloChangeTeam2 ? {
        team1: row.eloChangeTeam1,
        team2: row.eloChangeTeam2,
      } : undefined,
      eloMultiplier: row.eloMultiplier || undefined,
    };
    
    return NextResponse.json(updatedMatch);
  } catch (error) {
    console.error("Error updating match: ", error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: "Internal Server Error", details: errorMessage }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const stmt = database.prepare('DELETE FROM matches WHERE id = ?');
    const result = stmt.run(params.id);
    
    if (result.changes === 0) {
      return NextResponse.json({ error: 'Match not found' }, { status: 404 });
    }
    
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("Error deleting match: ", error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: "Internal Server Error", details: errorMessage }, { status: 500 });
  }
}
