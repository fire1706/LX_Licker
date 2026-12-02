'use client';

import { useState } from 'react';
import { Crown, CalendarRange } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { EmptyState, PlayerChip, PlayerMap, SeasonSelect, SeasonsResponse, formatDay, useJson } from './shared';

export default function SeasonsPanel({ players, initial }: { players: PlayerMap; initial: SeasonsResponse | null }) {
  const [seasonId, setSeasonId] = useState<string | null>(null);
  const { data: selected, loading } = useJson<SeasonsResponse>(seasonId ? `/api/stats/seasons?season=${seasonId}` : null);
  const data = (seasonId && selected) || initial;

  if (!data) return <Skeleton className="h-96 w-full" />;
  const season = data.season;
  const champions = data.seasons.filter(s => s.championId);
  const leader = data.standings.find(s => s.eligible);
  const endInclusive = new Date(new Date(season.end).getTime() - 1).toISOString();

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2"><CalendarRange className="h-5 w-5" /> Season {season.label}</CardTitle>
            <CardDescription>
              {formatDay(season.start)} – {formatDay(endInclusive)} · {season.matchCount} matches ·{' '}
              everyone starts at 1200 · champion needs {data.minMatches}+ matches
            </CardDescription>
          </div>
          <SeasonSelect seasons={data.seasons} value={season.id} onChange={setSeasonId} />
        </CardHeader>
        <CardContent className={cn('space-y-4', loading && 'opacity-60')}>
          {leader && (
            <div className="flex items-center gap-3 rounded-lg border border-yellow-500/40 bg-yellow-500/10 p-3">
              <Crown className="h-6 w-6 shrink-0 text-yellow-600 dark:text-yellow-400 fill-yellow-500" aria-hidden />
              <div className="min-w-0">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  {season.finished ? `Season ${season.label} champion` : 'Current leader'}
                </p>
                <PlayerChip player={players.get(leader.playerId)} className="font-semibold" />
              </div>
              <span className="ml-auto text-lg font-bold tabular-nums">{Math.round(leader.elo)}</span>
            </div>
          )}

          {data.standings.length === 0 ? (
            <EmptyState>No matches in this season yet.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-muted-foreground">
                  <tr className="border-b">
                    <th className="py-2 pr-2 text-left font-medium w-8">#</th>
                    <th className="py-2 pr-2 text-left font-medium">Player</th>
                    <th className="py-2 px-2 text-right font-medium">ELO</th>
                    <th className="py-2 px-2 text-right font-medium hidden sm:table-cell">+/-</th>
                    <th className="py-2 px-2 text-right font-medium">W-L</th>
                    <th className="py-2 pl-2 text-right font-medium hidden sm:table-cell">GD</th>
                  </tr>
                </thead>
                <tbody>
                  {data.standings.map(s => (
                    <tr key={s.playerId} className={cn('border-b last:border-0', !s.eligible && 'text-muted-foreground')}>
                      <td className="py-2 pr-2 tabular-nums">{s.eligible ? s.rank : '–'}</td>
                      <td className="py-2 pr-2 max-w-[160px]"><PlayerChip player={players.get(s.playerId)} /></td>
                      <td className="py-2 px-2 text-right font-semibold tabular-nums">{Math.round(s.elo)}</td>
                      <td className={cn('py-2 px-2 text-right tabular-nums hidden sm:table-cell', s.eloChange > 0 ? 'text-green-600 dark:text-green-400' : s.eloChange < 0 ? 'text-red-600 dark:text-red-400' : '')}>
                        {s.eloChange > 0 ? '+' : ''}{s.eloChange.toFixed(0)}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{s.wins}-{s.losses}</td>
                      <td className="py-2 pl-2 text-right tabular-nums hidden sm:table-cell">{s.goalsFor - s.goalsAgainst > 0 ? '+' : ''}{s.goalsFor - s.goalsAgainst}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.standings.some(s => !s.eligible) && (
                <p className="mt-2 text-xs text-muted-foreground">Greyed out: fewer than {data.minMatches} matches this season, not ranked.</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Crown className="h-5 w-5 text-yellow-600 dark:text-yellow-400" /> Hall of champions</CardTitle>
          <CardDescription>Winner of every finished season.</CardDescription>
        </CardHeader>
        <CardContent>
          {champions.length === 0 ? (
            <EmptyState>No finished season has a champion yet.</EmptyState>
          ) : (
            <ul className="divide-y">
              {champions.map(s => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="text-sm font-medium w-24 shrink-0">{s.label}</span>
                  <PlayerChip player={players.get(s.championId!)} className="mr-auto" />
                  <span className="text-xs text-muted-foreground">{s.matchCount} matches</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
