import { NextResponse } from 'next/server';
import { database } from '@/lib/database';
import { calculateStatsAndAchievements } from '@/lib/calculateStats';
import { getTournamentDetail } from '@/lib/tournamentServer';
import type { Match } from '@/types';

export const dynamic = 'force-dynamic';

/**
 * Everything the /tv kiosk shows, in one small payload: leaderboard, latest
 * results and active tournaments.
 */
export async function GET() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const playerRows = database.prepare(`
      SELECT id, firstName, lastName, acronym, status, nickname, imageUrl FROM players
    `).all() as any[];
    const rawPlayers = playerRows.map(r => ({
      id: r.id,
      firstName: r.firstName,
      lastName: r.lastName,
      acronym: r.acronym,
      status: (r.status || 'active') as 'active' | 'retired',
      nickname: r.nickname || undefined,
      imageUrl: r.imageUrl || undefined,
    }));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const matchRows = database.prepare(`
      SELECT id, team1Player1, team1Player2, team2Player1, team2Player2,
             team1Score, team2Score, date, eloChangeTeam1, eloChangeTeam2, eloMultiplier
      FROM matches ORDER BY date DESC
    `).all() as any[];
    const matches: Match[] = matchRows.map(r => ({
      id: r.id,
      team1: [r.team1Player1, r.team1Player2],
      team2: [r.team2Player1, r.team2Player2],
      team1Score: r.team1Score,
      team2Score: r.team2Score,
      date: r.date,
      players: [r.team1Player1, r.team1Player2, r.team2Player1, r.team2Player2],
      eloChange: r.eloChangeTeam1 && r.eloChangeTeam2 ? { team1: r.eloChangeTeam1, team2: r.eloChangeTeam2 } : undefined,
      eloMultiplier: r.eloMultiplier || undefined,
    }));

    const { playersWithStats, matchesWithElo } = calculateStatsAndAchievements(rawPlayers, matches);

    const leaderboard = playersWithStats
      .filter(p => p.status === 'active' && p.wins + p.losses > 0)
      .sort((a, b) => b.elo - a.elo)
      .slice(0, 10)
      .map(p => ({
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        nickname: p.nickname,
        acronym: p.acronym,
        imageUrl: p.imageUrl,
        status: p.status,
        elo: Math.round(p.elo),
        level: p.level,
        wins: p.wins,
        losses: p.losses,
        form: p.form ?? [],
        currentWinStreak: p.currentWinStreak,
      }));

    const eloById = new Map(matchesWithElo.map(m => [m.id, m.eloChange]));
    const recentMatches = matches.slice(0, 8).map(m => ({
      id: m.id,
      date: m.date,
      team1: m.team1,
      team2: m.team2,
      team1Score: m.team1Score,
      team2Score: m.team2Score,
      eloChange: eloById.get(m.id) ?? m.eloChange,
    }));

    const players = playersWithStats.map(p => ({
      id: p.id, firstName: p.firstName, lastName: p.lastName, nickname: p.nickname,
      acronym: p.acronym, imageUrl: p.imageUrl, level: p.level, status: p.status,
    }));

    const activeIds = database
      .prepare(`SELECT id FROM tournaments WHERE status = 'active' ORDER BY createdAt DESC LIMIT 3`)
      .all() as { id: string }[];
    const tournaments = activeIds.map(t => getTournamentDetail(t.id)).filter(Boolean);

    return NextResponse.json(
      { serverTime: new Date().toISOString(), leaderboard, recentMatches, players, tournaments, totalMatches: matches.length },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('Error building TV data:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
