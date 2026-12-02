'use server';

import { NextResponse } from 'next/server';
import { PlayerWithOptionalStats } from '@/types';
import { startOfWeek, startOfMonth, startOfYear, endOfDay } from 'date-fns';
import { calculateStatsAndAchievements } from '@/lib/calculateStats';
import { getStatsSnapshot, withSeasonTitles } from '@/lib/statsCache';
import { computeSeasonStandings, findSeasonById, getSeasonLengthMonths, seasonForDate } from '@/lib/seasons';

// GET /api/stats/dashboard?period=all|week|month|year|season[&season=2026-Q3]
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const period = searchParams.get('period') || 'all';
    const snapshot = getStatsSnapshot();

    if (period === 'all') {
      // For 'all time', we return stats for ALL players (including retired)
      return NextResponse.json(withSeasonTitles(snapshot.playersWithStats, snapshot));
    }

    if (period === 'season') {
      const len = getSeasonLengthMonths();
      const requested = searchParams.get('season');
      const season = requested ? findSeasonById(requested, len) : seasonForDate(new Date(), len);
      if (!season) return NextResponse.json({ error: 'Unknown season' }, { status: 404 });

      const result = snapshot.memo(`dashboard:season:${season.id}`, () => {
        const standings = computeSeasonStandings(snapshot.rawPlayers, snapshot.matches, season);
        const byId = new Map(snapshot.rawPlayers.map(p => [p.id, p]));
        return standings.map((s): PlayerWithOptionalStats => ({
          ...byId.get(s.playerId)!,
          wins: s.wins,
          losses: s.losses,
          goalsFor: s.goalsFor,
          goalsAgainst: s.goalsAgainst,
          elo: s.elo,
          eloChange: s.eloChange,
        }));
      });
      return NextResponse.json(withSeasonTitles(result, snapshot));
    }

    // For periodic calculations, we only care about currently active players
    const now = new Date();
    let startDate: Date;
    const endDate = endOfDay(now);

    switch (period) {
      case 'week':
        startDate = startOfWeek(now);
        break;
      case 'month':
        startDate = startOfMonth(now);
        break;
      case 'year':
        startDate = startOfYear(now);
        break;
      default:
        startDate = new Date(0);
        break;
    }

    const result = snapshot.memo(`dashboard:${period}:${startDate.toISOString()}:${endDate.toISOString()}`, () => {
      const activeRawPlayers = snapshot.rawPlayers.filter(p => (p.status ?? 'active') === 'active');
      const matchesBeforePeriod = snapshot.matches.filter(match => new Date(match.date) < startDate);
      const { playersWithStats: startPeriodPlayers } = calculateStatsAndAchievements(activeRawPlayers, matchesBeforePeriod);

      const matchesInPeriod = snapshot.matches.filter(match => {
        const matchDate = new Date(match.date);
        return matchDate >= startDate && matchDate <= endDate;
      });

      // Calculate stats just for the matches within the period
      const { playersWithStats: periodPlayerStats } = calculateStatsAndAchievements(activeRawPlayers, matchesInPeriod);

      return periodPlayerStats.map((periodPlayer): PlayerWithOptionalStats => {
        const startPeriodData = startPeriodPlayers.find(p => p.id === periodPlayer.id);
        const startElo = startPeriodData?.elo ?? 1200;
        const eloChangeFromPeriodMatches = periodPlayer.elo - 1200;

        return {
          id: periodPlayer.id,
          firstName: periodPlayer.firstName,
          lastName: periodPlayer.lastName,
          acronym: periodPlayer.acronym,
          nickname: periodPlayer.nickname,
          imageUrl: periodPlayer.imageUrl,
          status: periodPlayer.status,
          wins: periodPlayer.wins,
          losses: periodPlayer.losses,
          goalsFor: periodPlayer.goalsFor,
          goalsAgainst: periodPlayer.goalsAgainst,
          eloChange: eloChangeFromPeriodMatches,
          elo: startElo + eloChangeFromPeriodMatches,
        };
      });
    });

    return NextResponse.json(withSeasonTitles(result, snapshot));

  } catch (error) {
    console.error("Error fetching dashboard stats: ", error);
    return NextResponse.json([], { status: 500 });
  }
}
