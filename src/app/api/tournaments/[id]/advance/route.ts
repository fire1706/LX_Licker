'use server';

import { NextResponse } from 'next/server';
import { database, generateId } from '@/lib/database';
import { TournamentMatch, Tournament } from '@/types';
import { syncDoubleElim } from '@/lib/tournamentServer';

// Helper to get all matches for a given round
function getRoundMatches(tournamentId: string, round: number): TournamentMatch[] {
  const stmt = database.prepare(`
    SELECT * FROM tournament_matches 
    WHERE tournamentId = ? AND round = ?
  `);
  const rows = stmt.all(tournamentId, round) as any[];
  
  return rows.map(row => ({
    id: row.id,
    tournamentId: row.tournamentId,
    round: row.round,
    roundName: row.roundName,
    isSecondLeg: row.isSecondLeg === 1,
    isBye: row.isBye === 1,
    team1: row.team1Player1 ? [row.team1Player1, row.team1Player2] : [],
    team2: row.team2Player1 ? [row.team2Player1, row.team2Player2] : [],
    team1Name: row.team1Name,
    team2Name: row.team2Name,
    team1Score: row.team1Score,
    team2Score: row.team2Score,
    date: row.date,
    players: [row.team1Player1, row.team1Player2, row.team2Player1, row.team2Player2].filter(Boolean),
    isCompleted: row.isCompleted === 1,
  }));
}

// Helper to find the aggregate winner of a pairing
function getPairingWinner(team1Name: string, team2Name: string, roundMatches: TournamentMatch[]): string | null {
  const pairingKey = [team1Name, team2Name].sort().join('-');
  const relatedMatches = roundMatches.filter(m => !m.isBye && [m.team1Name, m.team2Name].sort().join('-') === pairingKey);

  if (relatedMatches.length === 0 || !relatedMatches.every(m => m.isCompleted)) {
    return null;
  }

  const score1 = relatedMatches.reduce((acc, m) => acc + (m.team1Name === team1Name ? m.team1Score : m.team2Score), 0);
  const score2 = relatedMatches.reduce((acc, m) => acc + (m.team1Name === team2Name ? m.team1Score : m.team2Score), 0);
  
  return score1 > score2 ? team1Name : team2Name;
}

function getNextRoundName(numTeamsInNextRound: number): string {
  if (numTeamsInNextRound <= 2) return "Final";
  if (numTeamsInNextRound <= 4) return "Semi-final";
  if (numTeamsInNextRound <= 8) return "Quarter-final";
  return `Round of ${numTeamsInNextRound}`;
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const tournamentId = params.id;
    const { currentRound } = await request.json().catch(() => ({}));

    // Use transaction for atomicity
    const transaction = database.transaction(() => {
      // Get tournament
      const tournamentStmt = database.prepare(`
        SELECT id, name, type, status, standingsJson
        FROM tournaments WHERE id = ?
      `);
      const tournament = tournamentStmt.get(tournamentId) as any;
      
      if (!tournament) throw new Error("Tournament not found");
      if (tournament.type === 'double_elimination') {
        // Double elimination is driven by the bracket: (re)create playable matches.
        syncDoubleElim(tournamentId);
        return;
      }
      if (tournament.type !== 'cup') throw new Error("This action is only for cup tournaments.");

      // Get tournament teams
      const teamsStmt = database.prepare('SELECT * FROM tournament_teams WHERE tournamentId = ?');
      const teams = teamsStmt.all(tournamentId) as any[];

      const tournamentData: Tournament = {
        id: tournament.id,
        name: tournament.name,
        type: tournament.type,
        status: tournament.status,
        createdAt: tournament.createdAt,
        teams,
        matches: [],
      };

      // Get current round matches
      const allCurrentRoundMatches = getRoundMatches(tournamentId, currentRound);
      const isRoundComplete = allCurrentRoundMatches.every(m => m.isCompleted);
      
      if (!isRoundComplete) {
        throw new Error("The current round is not yet complete.");
      }

      // Check if it's the final
      if (allCurrentRoundMatches.length > 0 && allCurrentRoundMatches[0]?.roundName === 'Final') {
        const finalMatch = allCurrentRoundMatches[0];
        const winnerName = finalMatch.team1Score > finalMatch.team2Score ? finalMatch.team1Name : finalMatch.team2Name;
        
        const updateStmt = database.prepare('UPDATE tournaments SET status = ?, winner = ? WHERE id = ?');
        updateStmt.run('completed', winnerName, tournamentId);
        return;
      }

      // Determine round winners
      const roundWinners = new Set<string>();
      const processedPairings = new Set<string>();

      for (const match of allCurrentRoundMatches) {
        if (match.isBye) {
          roundWinners.add(match.team1Name);
          continue;
        }
        
        const pairingKey = [match.team1Name, match.team2Name].sort().join('-');
        if (processedPairings.has(pairingKey)) continue;

        const winner = getPairingWinner(match.team1Name, match.team2Name, allCurrentRoundMatches);
        if (winner) {
          roundWinners.add(winner);
          processedPairings.add(pairingKey);
        } else {
          throw new Error(`Could not determine winner for pairing: ${pairingKey}`);
        }
      }
      
      let winnersArray = Array.from(roundWinners);
      let teamWithBye: string | null = null;
      
      if (winnersArray.length % 2 !== 0 && winnersArray.length > 1) {
        teamWithBye = winnersArray.pop()!;
      }

      const nextRound = currentRound + 1;
      const numTeamsForNextRound = winnersArray.length + (teamWithBye ? 1 : 0);
      const nextRoundName = getNextRoundName(numTeamsForNextRound);
      const isFinal = nextRoundName === 'Final';

      // Create next round matches
      const matchInsertStmt = database.prepare(`
        INSERT INTO tournament_matches (
          id, tournamentId, round, roundName, isSecondLeg, isBye,
          team1Player1, team1Player2, team2Player1, team2Player2,
          team1Name, team2Name, team1Score, team2Score, date, isCompleted, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (let i = 0; i < winnersArray.length; i += 2) {
        const team1Name = winnersArray[i];
        const team2Name = winnersArray[i + 1];
        
        const team1 = teams.find(t => t.name === team1Name);
        const team2 = teams.find(t => t.name === team2Name);
        
        if (!team1 || !team2) continue;

        const createdAt = new Date().toISOString();
        
        // First match
        matchInsertStmt.run(
          generateId(), tournamentId, nextRound, nextRoundName, 
          isFinal ? 0 : 0, 0,
          team1.player1, team1.player2, team2.player1, team2.player2,
          team1.name, team2.name, 0, 0, createdAt, 0, createdAt
        );

        // Second leg (if not final)
        if (!isFinal) {
          matchInsertStmt.run(
            generateId(), tournamentId, nextRound, nextRoundName,
            1, 0,
            team2.player1, team2.player2, team1.player1, team1.player2,
            team2.name, team1.name, 0, 0, createdAt, 0, createdAt
          );
        }
      }

      // Handle bye team
      if (teamWithBye) {
        const byeTeam = teams.find(t => t.name === teamWithBye);
        if (byeTeam) {
          matchInsertStmt.run(
            generateId(), tournamentId, nextRound, nextRoundName,
            0, 1,
            byeTeam.player1, byeTeam.player2, null, null,
            byeTeam.name, "BYE", 1, 0, new Date().toISOString(), 1, new Date().toISOString()
          );
        }
      }
    });

    transaction();
    return NextResponse.json({ message: 'Round advanced successfully' }, { status: 200 });

  } catch (error) {
    console.error(`Error advancing tournament round:`, error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
