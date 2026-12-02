'use server';

import { NextResponse } from 'next/server';
import { database, generateId } from '@/lib/database';
import { Match, NewMatchData } from '@/types';
import { computeMatchOutcome, loadMatches, loadRawPlayers, MatchOutcome } from '@/lib/matchEvents';
import { notifyMatchSaved } from '@/lib/notify';
import { startWeeklySummaryScheduler } from '@/lib/weeklySummary';

export async function GET() {
  try {
    const stmt = database.prepare(`
      SELECT 
        id,
        team1Player1,
        team1Player2,
        team2Player1,
        team2Player2,
        team1Score,
        team2Score,
        date,
        eloChangeTeam1,
        eloChangeTeam2,
        eloMultiplier
      FROM matches
      ORDER BY date DESC
    `);
    
    const rows = stmt.all() as any[];
    
    const matches: Match[] = rows.map(row => ({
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
    }));
    
    return NextResponse.json(matches);
  } catch (error) {
    console.error("Error fetching matches: ", error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: "Internal Server Error", details: errorMessage }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const matchData: NewMatchData = await request.json();
    
    // Snapshot for the before/after comparison (celebrations + notifications).
    let previous: { players: ReturnType<typeof loadRawPlayers>; matches: Match[] } | null = null;
    try {
      previous = { players: loadRawPlayers(database), matches: loadMatches(database) };
    } catch (e) {
      console.error('Could not snapshot stats before saving the match', e);
    }

    const matchId = generateId();
    const dateISO = new Date().toISOString();
    
    const stmt = database.prepare(`
      INSERT INTO matches (
        id, team1Player1, team1Player2, team2Player1, team2Player2,
        team1Score, team2Score, date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(
      matchId,
      matchData.team1[0],
      matchData.team1[1],
      matchData.team2[0],
      matchData.team2[1],
      matchData.team1Score,
      matchData.team2Score,
      dateISO
    );
    
    const savedMatch: Match = {
      id: matchId,
      ...matchData,
      date: dateISO,
      players: [...matchData.team1, ...matchData.team2],
    };
    
    // Never let celebrations or notifications fail the save.
    let outcome: MatchOutcome | null = null;
    if (previous) {
      try {
        outcome = computeMatchOutcome(previous.players, previous.matches, savedMatch);
        notifyMatchSaved(outcome);
      } catch (e) {
        console.error('Could not compute match outcome', e);
      }
    }
    startWeeklySummaryScheduler(); // no-op if already running

    return NextResponse.json({ ...savedMatch, outcome }, { status: 201 });
  } catch (error) {
    console.error("Error adding match: ", error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: "Internal Server Error", details: errorMessage }, { status: 500 });
  }
}
