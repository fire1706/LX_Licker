'use server';

import { NextResponse } from 'next/server';
import { validatePlayerImageUrl } from '@/lib/playerImage';
import { database, generateId } from '@/lib/database';
import { Player } from '@/types';

type NewPlayerData = Omit<Player, 'id' | 'wins' | 'losses' | 'goalsFor' | 'goalsAgainst' | 'achievements' | 'status'>;

export async function GET() {
  try {
    const stmt = database.prepare(`
      SELECT id, firstName, lastName, acronym, status, nickname, imageUrl
      FROM players
      ORDER BY firstName ASC
    `);
    
    const players = stmt.all() as Array<{
      id: string;
      firstName: string;
      lastName: string;
      acronym: string;
      status: string;
    }>;
    
    return NextResponse.json(players);
  } catch (error) {
    console.error("Error fetching players: ", error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: "Internal Server Error", details: errorMessage }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const playerData: NewPlayerData = await request.json();

    const imageError = validatePlayerImageUrl((playerData as any)?.imageUrl);
    if (imageError) {
      return NextResponse.json({ error: imageError }, { status: 400 });
    }
    
    const playerId = generateId();
    
    const stmt = database.prepare(`
      INSERT INTO players (
        id, firstName, lastName, acronym, status, nickname, imageUrl,
        wins, losses, goalsFor, goalsAgainst,
        elo, highestElo, lowestElo, xp, level,
        longestWinStreak, longestLossStreak,
        currentWinStreak, currentLossStreak
      ) VALUES (?, ?, ?, ?, 'active', ?, ?, 0, 0, 0, 0, 1200, 1200, 1200, 0, 1, 0, 0, 0, 0)
    `);
    
    stmt.run(
      playerId,
      playerData.firstName,
      playerData.lastName,
      playerData.acronym,
      (playerData as any).nickname || null,
      (playerData as any).imageUrl || null
    );
    
    const savedPlayer = {
      id: playerId,
      ...playerData,
      status: 'active',
      wins: 0,
      losses: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      achievements: [],
      elo: 1200,
      highestElo: 1200,
      lowestElo: 1200,
      xp: 0,
      level: 1,
      longestWinStreak: 0,
      longestLossStreak: 0,
      currentWinStreak: 0,
      currentLossStreak: 0,
    };
    
    return NextResponse.json(savedPlayer, { status: 201 });
  } catch (error) {
    console.error("Error adding player: ", error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: "Internal Server Error", details: errorMessage }, { status: 500 });
  }
}
