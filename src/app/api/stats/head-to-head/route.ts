'use server';

import { NextResponse } from 'next/server';
import { Rivalry } from '@/types';
import { getStatsSnapshot } from '@/lib/statsCache';
import { headToHeadForm } from '@/lib/statsEngine';

function arraysEqual(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((val, index) => val === sortedB[index]);
}

export async function GET(request: Request) {
  try {
    const snapshot = getStatsSnapshot();
    const allMatches = snapshot.matches;
    const playerMap = new Map(snapshot.playersWithStats.map(p => [p.id, p]));

    const rivalryMap = new Map<string, { p1: string, p2: string, count: number, p1Wins: number, p2Wins: number, lastMatchDate: string }>();

    for (const match of allMatches) {
      const [p1, p2] = match.team1;
      const [p3, p4] = match.team2;
      const opponents = [[p1, p3], [p1, p4], [p2, p3], [p2, p4]];

      for (const opponentPair of opponents) {
        const [id1, id2] = opponentPair.sort();
        const key = `${id1}-${id2}`;
        
        const rivalry = rivalryMap.get(key) ?? { p1: id1, p2: id2, count: 0, p1Wins: 0, p2Wins: 0, lastMatchDate: '' };
        
        rivalry.count++;
        rivalry.lastMatchDate = match.date;

        const p1IsWinner = (match.team1.includes(id1) && match.team1Score > match.team2Score) || (match.team2.includes(id1) && match.team2Score > match.team1Score);
        
        if (p1IsWinner) rivalry.p1Wins++; else rivalry.p2Wins++;

        rivalryMap.set(key, rivalry);
      }
    }
    
    const topRivalries = Array.from(rivalryMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map(r => ({
        player1: playerMap.get(r.p1),
        player2: playerMap.get(r.p2),
        matchesPlayed: r.count,
        player1Wins: r.p1Wins,
        player2Wins: r.p2Wins,
        lastMatchDate: r.lastMatchDate
      })).filter(r => r.player1 && r.player2) as Rivalry[];

    return NextResponse.json(topRivalries);

  } catch (error) {
    console.error("Error fetching top rivalries: ", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { playerIds } = await request.json();

    if (!Array.isArray(playerIds) || (playerIds.length !== 2 && playerIds.length !== 4)) {
      return NextResponse.json({ error: 'Two or four player IDs are required' }, { status: 400 });
    }

    const snapshot = getStatsSnapshot();
    const allMatches = snapshot.matches;
    // ELO change of each match, from the same replay as the leaderboard.
    const eloChangeByMatch = new Map(snapshot.eloSteps.map(step => [step.match.id, step.change]));

    // Filter matches to only those that contain ALL specified players
    const relevantMatches = allMatches
      .filter(match => playerIds.every(playerId => match.players.includes(playerId)));

    if (playerIds.length === 2) {
      // 1v1 Head-to-Head Logic
      const [player1Id, player2Id] = playerIds;

      // Now process the relevant matches with correct ELO context
      let totalMatchesAgainst = 0;
      let player1Wins = 0;
      let player2Wins = 0;
      let matchesAsTeammatesCount = 0;
      let teammateWins = 0;

      let p1GoalsFor = 0;
      let p1GoalsAgainst = 0;
      let p2GoalsFor = 0;
      let p2GoalsAgainst = 0;
      let p1CleanSheets = 0;
      let p2CleanSheets = 0;
      let netEloExchange = 0;
      
      for (const match of relevantMatches) {
        const p1InTeam1 = match.team1.includes(player1Id);
        const p2InTeam1 = match.team1.includes(player2Id);
        const p1InTeam2 = match.team2.includes(player1Id);
        const p2InTeam2 = match.team2.includes(player2Id);

        const areTeammates = (p1InTeam1 && p2InTeam1) || (p1InTeam2 && p2InTeam2);
        const team1Won = match.team1Score > match.team2Score;
        const team2Won = match.team2Score > match.team1Score;

        if (areTeammates) {
          matchesAsTeammatesCount++;
          const wonAsTeam1 = p1InTeam1 && team1Won;
          const wonAsTeam2 = p1InTeam2 && team2Won;
          if (wonAsTeam1 || wonAsTeam2) {
            teammateWins++;
          }
        } else {
          totalMatchesAgainst++;
          
          const ratingChangeTeam1 = eloChangeByMatch.get(match.id);
          if (ratingChangeTeam1 === undefined) continue;

          const p1EloChange = p1InTeam1 ? ratingChangeTeam1 : -ratingChangeTeam1;
          netEloExchange += p1EloChange;
          
          const p1Score = p1InTeam1 ? match.team1Score : match.team2Score;
          const p2Score = p2InTeam1 ? match.team1Score : match.team2Score;

          p1GoalsFor += p1Score;
          p1GoalsAgainst += p2Score;
          p2GoalsFor += p2Score;
          p2GoalsAgainst += p1Score;

          if ((p1InTeam1 && team1Won) || (p1InTeam2 && team2Won)) {
            player1Wins++;
            if (p2Score === 0 && p1Score >= 11) p1CleanSheets++;
          } else {
            player2Wins++;
            if (p1Score === 0 && p2Score >= 11) p2CleanSheets++;
          }
        }
      }

      const stats = {
        type: 'players',
        summary: {
          totalMatchesAgainst,
          player1Wins,
          player2Wins,
          player1GoalsFor: p1GoalsFor,
          player1GoalsAgainst: p1GoalsAgainst,
          player2GoalsFor: p2GoalsFor,
          player2GoalsAgainst: p2GoalsAgainst,
          player1CleanSheets: p1CleanSheets,
          player2CleanSheets: p2CleanSheets,
          netEloExchange,
        },
        matchesAsTeammates: {
          count: matchesAsTeammatesCount,
          wins: teammateWins,
          losses: matchesAsTeammatesCount - teammateWins,
        },
        // Last 5 matches as opponents, newest first, result from player 1's side.
        recentForm: headToHeadForm(allMatches, [player1Id], [player2Id], 5),
      };
      return NextResponse.json(stats);

    } else {
      // 2v2 Head-to-Head Logic
      const team1Ids = playerIds.slice(0, 2);
      const team2Ids = playerIds.slice(2, 4);

      let team1Wins = 0;
      let team2Wins = 0;
      let totalMatches = 0;

      for (const match of relevantMatches) {
        const team1IsTeam1InMatch = arraysEqual(match.team1, team1Ids);
        const team1IsTeam2InMatch = arraysEqual(match.team2, team1Ids);
        const team2IsTeam1InMatch = arraysEqual(match.team1, team2Ids);
        const team2IsTeam2InMatch = arraysEqual(match.team2, team2Ids);

        if ((team1IsTeam1InMatch && team2IsTeam2InMatch) || (team1IsTeam2InMatch && team2IsTeam1InMatch)) {
          totalMatches++;
          const team1Won = team1IsTeam1InMatch ? match.team1Score > match.team2Score : match.team2Score > match.team1Score;
          if (team1Won) {
            team1Wins++;
          } else {
            team2Wins++;
          }
        }
      }

      const stats = {
        type: 'teams',
        summary: {
          totalMatches,
          team1Wins,
          team2Wins,
        },
        // Last 5 meetings of these exact teams, newest first, result from team 1's side.
        recentForm: headToHeadForm(allMatches, team1Ids, team2Ids, 5),
      };
      return NextResponse.json(stats);
    }

  } catch (error) {
    console.error("Error fetching head-to-head stats: ", error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: "Internal Server Error", details: errorMessage }, { status: 500 });
  }
}
