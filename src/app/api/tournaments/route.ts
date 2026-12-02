'use server';

import { NextResponse } from 'next/server';
import { database, generateId } from '@/lib/database';
import { Tournament, TournamentMatch, TournamentTeam, TournamentType, Player } from '@/types';
import { initDoubleElim } from '@/lib/tournamentServer';

const TOURNAMENT_TYPES: TournamentType[] = ['league', 'cup', 'double_elimination'];

// Helper function to generate pairs from a list of teams
function generatePairs<T>(items: T[]): [T, T][] {
  const pairs: [T, T][] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      pairs.push([items[i], items[j]]);
    }
  }
  return pairs;
}

function getRoundName(numTeams: number): string {
  if (numTeams <= 2) return "Final";
  if (numTeams <= 4) return "Semi-final";
  if (numTeams <= 8) return "Quarter-final";
  return `Round of ${numTeams}`;
}

async function getPlayersElo(playerIds: string[]): Promise<Map<string, number>> {
  const playersMap = new Map<string, number>();
  const stmt = database.prepare('SELECT id, elo FROM players WHERE id IN (' + playerIds.map(() => '?').join(',') + ')');
  const players = stmt.all(...playerIds) as Array<{ id: string; elo: number }>;
  
  playerIds.forEach(id => {
    const player = players.find(p => p.id === id);
    playersMap.set(id, player?.elo ?? 1200);
  });
  return playersMap;
}

export async function GET() {
  try {
    const stmt = database.prepare(`
      SELECT id, name, type, status, createdAt, winner, standingsJson, bracketJson
      FROM tournaments
      ORDER BY createdAt DESC
    `);
    
    const rows = stmt.all() as any[];
    
    const tournaments: Tournament[] = [];
    
    for (const row of rows) {
      // Get teams for this tournament
      const teamsStmt = database.prepare(`
        SELECT id, name, player1, player2, elo
        FROM tournament_teams
        WHERE tournamentId = ?
      `);
      const teams = teamsStmt.all(row.id) as TournamentTeam[];
      
      // Get match IDs for this tournament
      const matchIdsStmt = database.prepare(`
        SELECT id FROM tournament_matches WHERE tournamentId = ?
      `);
      const matchIds = (matchIdsStmt.all(row.id) as Array<{ id: string }>).map(m => m.id);
      
      tournaments.push({
        id: row.id,
        name: row.name,
        type: row.type,
        status: row.status,
        createdAt: row.createdAt,
        teams,
        matches: matchIds,
        winner: row.winner || undefined,
        standings: row.standingsJson ? JSON.parse(row.standingsJson) : undefined,
        bracket: row.bracketJson ? JSON.parse(row.bracketJson) : undefined,
      });
    }
    
    return NextResponse.json(tournaments);
  } catch (error) {
    console.error("Error fetching tournaments: ", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, type, teams, bracketReset } = body as { name: string, type: TournamentType, teams: TournamentTeam[], bracketReset?: boolean };

    // Validation
    if (!name || !type || !TOURNAMENT_TYPES.includes(type) || !teams || !Array.isArray(teams) || teams.length < 2) {
      return NextResponse.json({ error: 'Missing or invalid tournament data.' }, { status: 400 });
    }
    if (type === 'double_elimination' && teams.length > 32) {
      return NextResponse.json({ error: 'Double elimination supports up to 32 teams.' }, { status: 400 });
    }

    const tournamentId = generateId();
    const createdAt = new Date().toISOString();
    const tournamentMatches: Array<Omit<TournamentMatch, 'id'> & { id: string }> = [];

    // Always assign server-side team IDs: tournament_teams.id is a global primary
    // key, and the creation form sends placeholder ids ("team-1", ...).
    teams.forEach(team => {
      team.id = generateId();
    });

    // Generate matches based on tournament type
    if (type === 'league') {
      const pairs = generatePairs(teams);
      pairs.forEach(([teamA, teamB]) => {
        // Each pair plays twice
        for (let i = 0; i < 2; i++) {
          const matchId = generateId();
          const match = {
            id: matchId,
            tournamentId,
            team1: [teamA.player1, teamA.player2],
            team2: [teamB.player1, teamB.player2],
            team1Name: teamA.name,
            team2Name: teamB.name,
            team1Score: 0,
            team2Score: 0,
            date: createdAt,
            players: [teamA.player1, teamA.player2, teamB.player1, teamB.player2],
            isCompleted: false,
          };
          // Swap teams for the second match
          if (i === 1) {
            [match.team1, match.team2] = [match.team2, match.team1];
            [match.team1Name, match.team2Name] = [match.team2Name, match.team1Name];
          }
          tournamentMatches.push(match);
        }
      });
    } else if (type === 'double_elimination') {
      // Seed by combined team ELO (best first); matches are created from the bracket below.
      const playerElos = await getPlayersElo(teams.flatMap(t => [t.player1, t.player2]));
      teams.forEach(team => {
        team.elo = (playerElos.get(team.player1) || 1200) + (playerElos.get(team.player2) || 1200);
      });
      teams.sort((a, b) => (b.elo || 0) - (a.elo || 0));
    } else if (type === 'cup') {
      const allPlayerIds = teams.flatMap(t => [t.player1, t.player2]);
      const playerElos = await getPlayersElo(allPlayerIds);
      
      teams.forEach(team => {
        const elo1 = playerElos.get(team.player1) || 1200;
        const elo2 = playerElos.get(team.player2) || 1200;
        team.elo = elo1 + elo2;
      });

      const sortedTeams = teams.sort((a, b) => (b.elo || 0) - (a.elo || 0));
      const numTeams = sortedTeams.length;
      const nextPowerOfTwo = Math.pow(2, Math.ceil(Math.log2(numTeams)));
      const numByes = nextPowerOfTwo - numTeams;
      
      const teamsWithByes = sortedTeams.slice(0, numByes);
      const teamsInFirstRound = sortedTeams.slice(numByes);

      const round = 1;
      const roundName = getRoundName(nextPowerOfTwo);
      
      // Add byes as completed matches
      for (const team of teamsWithByes) {
        const matchId = generateId();
        tournamentMatches.push({
          id: matchId,
          tournamentId,
          round,
          roundName,
          isBye: true,
          team1: [team.player1, team.player2],
          team1Name: team.name,
          team2: [],
          team2Name: "BYE",
          team1Score: 1,
          team2Score: 0,
          date: createdAt,
          players: [team.player1, team.player2],
          isCompleted: true,
        });
      }
      
      // Create matches for the first round
      for (let i = 0; i < teamsInFirstRound.length; i += 2) {
        const teamA = teamsInFirstRound[i];
        const teamB = teamsInFirstRound[i + 1];
        
        if (numTeams === 2) {
          const matchId = generateId();
          tournamentMatches.push({
            id: matchId,
            tournamentId,
            round,
            roundName,
            team1: [teamA.player1, teamA.player2],
            team2: [teamB.player1, teamB.player2],
            team1Name: teamA.name,
            team2Name: teamB.name,
            team1Score: 0,
            team2Score: 0,
            date: createdAt,
            players: [teamA.player1, teamA.player2, teamB.player1, teamB.player2],
            isCompleted: false,
          });
        } else {
          const match1Id = generateId();
          const match2Id = generateId();
          
          tournamentMatches.push({
            id: match1Id,
            tournamentId,
            round,
            roundName,
            isSecondLeg: false,
            team1: [teamA.player1, teamA.player2],
            team2: [teamB.player1, teamB.player2],
            team1Name: teamA.name,
            team2Name: teamB.name,
            team1Score: 0,
            team2Score: 0,
            date: createdAt,
            players: [teamA.player1, teamA.player2, teamB.player1, teamB.player2],
            isCompleted: false,
          });
          
          tournamentMatches.push({
            id: match2Id,
            tournamentId,
            round,
            roundName,
            isSecondLeg: true,
            team1: [teamB.player1, teamB.player2],
            team2: [teamA.player1, teamA.player2],
            team1Name: teamB.name,
            team2Name: teamA.name,
            team1Score: 0,
            team2Score: 0,
            date: createdAt,
            players: [teamA.player1, teamA.player2, teamB.player1, teamB.player2],
            isCompleted: false,
          });
        }
      }
    }


    const standingsJson = type === 'league' ? JSON.stringify(teams.map(team => ({
        teamId: team.id,
        teamName: team.name,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        points: 0,
      }))) : null;
    // Use transaction for atomic insert
    const transaction = database.transaction(() => {
      // Insert tournament
      

      const tournamentStmt = database.prepare(`
        INSERT INTO tournaments (id, name, type, status, createdAt, standingsJson)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      tournamentStmt.run(tournamentId, name, type, 'active', createdAt, standingsJson);

      // Insert teams
      const teamStmt = database.prepare(`
        INSERT INTO tournament_teams (id, tournamentId, name, player1, player2, elo)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      teams.forEach(team => {
        teamStmt.run(team.id, tournamentId, team.name, team.player1, team.player2, team.elo || null);
      });

      // Insert matches
      const matchStmt = database.prepare(`
        INSERT INTO tournament_matches (
          id, tournamentId, round, roundName, isSecondLeg, isBye,
          team1Player1, team1Player2, team2Player1, team2Player2,
          team1Name, team2Name, team1Score, team2Score, date, isCompleted, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      
      tournamentMatches.forEach(match => {
        matchStmt.run(
          match.id,
          match.tournamentId,
          match.round || null,
          match.roundName || null,
          match.isSecondLeg ? 1 : 0,
          match.isBye ? 1 : 0,
          match.team1[0] || null,
          match.team1[1] || null,
          match.team2[0] || null,
          match.team2[1] || null,
          match.team1Name,
          match.team2Name,
          match.team1Score,
          match.team2Score,
          match.date,
          match.isCompleted ? 1 : 0,
          createdAt
        );
      });

      if (type === 'double_elimination') {
        initDoubleElim(tournamentId, teams.map(t => t.id), bracketReset !== false);
      }
    });

    transaction();

    const newTournament: Tournament = {
      id: tournamentId,
      name,
      type,
      status: 'active',
      createdAt,
      teams,
      matches: tournamentMatches.map(m => m.id),
      standings: type === 'league' ? JSON.parse(standingsJson!) : undefined,
    };

    return NextResponse.json(newTournament, { status: 201 });

  } catch (error) {
    console.error("Error creating tournament: ", error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: "Internal Server Error", details: errorMessage }, { status: 500 });
  }
}
