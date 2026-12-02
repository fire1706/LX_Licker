'use server';

import { NextResponse } from 'next/server';
import { validatePlayerImageUrl } from '@/lib/playerImage';
import { database } from '@/lib/database';
import { Match, Player, PerformanceRecord, PlayerAnalysisData, SignatureStats } from '@/types';
import { getStatsSnapshot, withSeasonTitles } from '@/lib/statsCache';
import { isAdminRequest } from '@/lib/adminAuth';
import { logAdminAction } from '@/lib/audit';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const playerId = params.id;

    const snapshot = getStatsSnapshot();

    // 1. Player must exist
    if (!snapshot.rawPlayers.some(p => p.id === playerId)) {
      return NextResponse.json({ error: 'Player not found' }, { status: 404 });
    }

    // 2. All matches (oldest first) and all-time stats, from the shared stats cache
    const allMatches: Match[] = snapshot.matchesWithElo;
    const playersWithStats = withSeasonTitles(snapshot.playersWithStats, snapshot);
    const allPlayersList: Player[] = playersWithStats;
    const fullPlayerData = playersWithStats.find(p => p.id === playerId);

    if (!fullPlayerData) {
      return NextResponse.json({ error: 'Could not calculate stats for player.' }, { status: 500 });
    }

    // 3. Perform detailed analysis for the specific player
    const playerMatches = allMatches.filter(m => m.players.includes(playerId));
    const performanceTrend: PerformanceRecord[] = [];
    const teammateWins: { [teammateId: string]: number } = {};
    const opponentLosses: { [opponentId: string]: number } = {};
    let blueWins = 0, blueLosses = 0, redWins = 0, redLosses = 0;

    // ELO right after each match, from the cached replay
    const eloAfter = new Map<string, number>();
    for (const step of snapshot.eloSteps) {
      if (playerId in step.after) eloAfter.set(step.match.id, step.after[playerId]);
    }

    let winsSoFar = 0;
    for (let i = 0; i < playerMatches.length; i++) {
      const match = playerMatches[i];
      const isTeam1 = match.team1.includes(playerId);
      if ((isTeam1 && match.team1Score > match.team2Score) || (!isTeam1 && match.team2Score > match.team1Score)) winsSoFar++;

      // Trend covers the last 20 matches
      if (playerMatches.length - i <= 20) {
        performanceTrend.push({
          match: performanceTrend.length + 1,
          winRate: (winsSoFar / (i + 1)) * 100,
          elo: eloAfter.get(match.id) ?? 1200,
        });
      }
    }

    for (const match of playerMatches) {
      const isTeam1 = match.team1.includes(playerId);
      const won = (isTeam1 && match.team1Score > match.team2Score) || (!isTeam1 && match.team2Score > match.team1Score);

      if (isTeam1) {
        if (won) blueWins++; else blueLosses++;
      } else {
        if (won) redWins++; else redLosses++;
      }

      if (won) {
        const teammateId = isTeam1 ? match.team1.find(p => p !== playerId) : match.team2.find(p => p !== playerId);
        if (teammateId) {
          teammateWins[teammateId] = (teammateWins[teammateId] || 0) + 1;
        }
      } else {
        const opponentTeam = isTeam1 ? match.team2 : match.team1;
        opponentTeam.forEach(oppId => {
          opponentLosses[oppId] = (opponentLosses[oppId] || 0) + 1;
        });
      }
    }

    // Signature Stat Calculation
    let fortressPlayerId = '';
    let minGaPerMatch = Infinity;
    let finisherPlayerId = '';
    let maxClutchWins = -1;

    for (const p of playersWithStats) {
      const totalGames = p.wins + p.losses;
      if (totalGames === 0) continue;

      const gaPerMatch = p.goalsAgainst / totalGames;
      if (gaPerMatch < minGaPerMatch) {
        minGaPerMatch = gaPerMatch;
        fortressPlayerId = p.id;
      }

      let pClutchWins = 0;
      allMatches.forEach(m => {
        const isWinner = (m.team1.includes(p.id) && m.team1Score > m.team2Score) || (m.team2.includes(p.id) && m.team2Score > m.team1Score);
        if (isWinner && Math.abs(m.team1Score - m.team2Score) === 2) {
          pClutchWins++;
        }
      });
      
      if (pClutchWins > maxClutchWins) {
        maxClutchWins = pClutchWins;
        finisherPlayerId = p.id;
      }
    }
    
    const signatureStats: SignatureStats = {
      isFortress: playerId === fortressPlayerId && minGaPerMatch !== Infinity,
      isFinisher: playerId === finisherPlayerId && maxClutchWins > 0,
    };

    const findPartner = (record: { [id: string]: number }) => {
      let partnerId: string | null = null;
      let maxCount = 0;
      for (const id in record) {
        if (record[id] > maxCount) {
          maxCount = record[id];
          partnerId = id;
        }
      }
      if (!partnerId) return null;
      const partnerPlayer = allPlayersList.find(p => p.id === partnerId);
      return partnerPlayer ? { player: partnerPlayer, count: maxCount } : null;
    };

    const dynamicDuoData = findPartner(teammateWins);
    const nemesisData = findPartner(opponentLosses);
    
    const analysis: PlayerAnalysisData & { signatureStats: SignatureStats } = {
      player: fullPlayerData,
      matches: playerMatches,
      allPlayers: playersWithStats,
      performanceTrend,
      dynamicDuo: dynamicDuoData ? { player: dynamicDuoData.player, wins: dynamicDuoData.count } : null,
      nemesis: nemesisData ? { player: nemesisData.player, losses: nemesisData.count } : null,
      blueWins,
      blueLosses,
      redWins,
      redLosses,
      signatureStats,
    };

    return NextResponse.json(analysis);

  } catch (error) {
    console.error("Error fetching player details: ", error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: "Internal Server Error", details: errorMessage }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const body = await request.json();
    const { status, nickname, imageUrl, firstName, lastName, acronym } = body;

    // Profile fields (name, acronym, nickname, picture) are admin-only.
    // Retiring / reactivating a player stays open to everyone, as before.
    const profileEdit = [nickname, imageUrl, firstName, lastName, acronym].some(v => v !== undefined);
    if (profileEdit && !isAdminRequest(request)) {
      return NextResponse.json({ error: 'Admin password required to edit profiles' }, { status: 401 });
    }

    // Build dynamic update
    const updates: string[] = [];
    const values: any[] = [];

    const requiredText = (value: unknown, field: string, max: number): string | NextResponse => {
      if (typeof value !== 'string' || !value.trim()) {
        return NextResponse.json({ error: `${field} cannot be empty` }, { status: 400 });
      }
      if (value.trim().length > max) {
        return NextResponse.json({ error: `${field} is too long (max ${max} characters)` }, { status: 400 });
      }
      return value.trim();
    };

    for (const [field, value, max] of [
      ['firstName', firstName, 50],
      ['lastName', lastName, 50],
      ['acronym', acronym, 5],
    ] as const) {
      if (value === undefined) continue;
      const checked = requiredText(value, field, max);
      if (checked instanceof NextResponse) return checked;
      updates.push(`${field} = ?`);
      values.push(field === 'acronym' ? checked.toUpperCase() : checked);
    }

    const imageError = validatePlayerImageUrl(imageUrl);
    if (imageError) {
      return NextResponse.json({ error: imageError }, { status: 400 });
    }

    if (status !== undefined) {
      if (status !== 'active' && status !== 'retired') {
        return NextResponse.json({ error: 'Invalid status value' }, { status: 400 });
      }
      updates.push('status = ?');
      values.push(status);
    }
    if (nickname !== undefined) {
      updates.push('nickname = ?');
      values.push(nickname || null);
    }
    if (imageUrl !== undefined) {
      updates.push('imageUrl = ?');
      values.push(imageUrl || null);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    const before = profileEdit
      ? (database.prepare('SELECT firstName, lastName, acronym, nickname, imageUrl FROM players WHERE id = ?').get(params.id) as Record<string, string | null> | undefined)
      : undefined;

    values.push(params.id);
    const stmt = database.prepare(`UPDATE players SET ${updates.join(', ')} WHERE id = ?`);
    const result = stmt.run(...values);

    if (result.changes === 0) {
      return NextResponse.json({ error: 'Player not found' }, { status: 404 });
    }

    if (profileEdit && before) {
      const after = database.prepare('SELECT firstName, lastName, acronym, nickname, imageUrl FROM players WHERE id = ?').get(params.id) as Record<string, string | null>;
      // Pictures can be large data: URLs, so only record whether they changed.
      const short = (k: string, v: string | null) => (k === 'imageUrl' && v ? (v.startsWith('data:') ? '(uploaded image)' : v.slice(0, 200)) : v);
      const changed = Object.keys(after)
        .filter(k => (before[k] ?? null) !== (after[k] ?? null))
        .map(k => ({ field: k, from: short(k, before[k] ?? null), to: short(k, after[k] ?? null) }));
      if (changed.length > 0) {
        logAdminAction(
          'player.edit',
          `Edited profile of ${before.firstName} ${before.lastName}: ${changed.map(c => c.field).join(', ')}`,
          { playerId: params.id, changes: changed },
          request
        );
      }
    }

    return NextResponse.json({ id: params.id, ...body });

  } catch (error) {
    console.error("Error updating player: ", error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: "Internal Server Error", details: errorMessage }, { status: 500 });
  }
}
