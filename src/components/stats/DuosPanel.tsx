'use client';

import { useState } from 'react';
import { Users, ThumbsUp, ThumbsDown } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import PlayerAvatar from '@/components/PlayerAvatar';
import { EmptyState, PlayerMap, SeasonOption, SeasonSelect, TeamNames, useJson } from './shared';

interface Duo {
  playerIds: [string, string];
  matches: number;
  wins: number;
  losses: number;
  winRate: number;
  goalsFor: number;
  goalsAgainst: number;
  eligible: boolean;
}
interface DuosResponse { minMatches: number; duos: Duo[]; best: Duo[]; worst: Duo[] }

function DuoAvatars({ ids, players }: { ids: string[]; players: PlayerMap }) {
  return (
    <span className="flex -space-x-2 shrink-0">
      {ids.map(id => { const p = players.get(id); return p ? <PlayerAvatar key={id} player={p} className="h-7 w-7" /> : null; })}
    </span>
  );
}

function DuoRow({ duo, players, rank }: { duo: Duo; players: PlayerMap; rank?: number }) {
  return (
    <li className={cn('flex items-center gap-3 py-2', !duo.eligible && 'text-muted-foreground')}>
      {rank !== undefined && <span className="w-6 text-sm tabular-nums">{duo.eligible ? rank : '–'}</span>}
      <DuoAvatars ids={duo.playerIds} players={players} />
      <TeamNames ids={duo.playerIds} players={players} className="text-sm truncate mr-auto" />
      <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">{duo.wins}-{duo.losses}</span>
      <span className="w-14 text-right font-semibold tabular-nums">{duo.winRate.toFixed(0)}%</span>
    </li>
  );
}

export default function DuosPanel({ players, seasons }: { players: PlayerMap; seasons: SeasonOption[] }) {
  const [scope, setScope] = useState('all');
  const [showAll, setShowAll] = useState(false);
  const { data, loading } = useJson<DuosResponse>(scope === 'all' ? '/api/stats/duos' : `/api/stats/duos?season=${scope}`);

  const eligible = data?.duos.filter(d => d.eligible) ?? [];
  const others = data?.duos.filter(d => !d.eligible) ?? [];

  return (
    <div className={cn('space-y-4', loading && data && 'opacity-60')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Win rate of every pair of teammates. Ranked with at least {data?.minMatches ?? '…'} matches together.
        </p>
        <SeasonSelect seasons={seasons} value={scope} onChange={setScope} allTimeOption />
      </div>

      {!data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base"><ThumbsUp className="h-5 w-5 text-green-600 dark:text-green-400" /> Best duos</CardTitle>
              </CardHeader>
              <CardContent>
                {data.best.length === 0 ? <EmptyState>No duo has enough matches yet.</EmptyState> : (
                  <ul className="divide-y">{data.best.map(d => <DuoRow key={d.playerIds.join()} duo={d} players={players} />)}</ul>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base"><ThumbsDown className="h-5 w-5 text-red-600 dark:text-red-400" /> Worst duos</CardTitle>
              </CardHeader>
              <CardContent>
                {data.worst.length === 0 ? <EmptyState>Not enough eligible duos yet.</EmptyState> : (
                  <ul className="divide-y">{data.worst.map(d => <DuoRow key={d.playerIds.join()} duo={d} players={players} />)}</ul>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" /> Duo ranking</CardTitle>
              <CardDescription>{eligible.length} duos with {data.minMatches}+ matches together.</CardDescription>
            </CardHeader>
            <CardContent>
              {eligible.length === 0 ? <EmptyState>No duo has played {data.minMatches} matches together yet.</EmptyState> : (
                <ul className="divide-y">{eligible.map((d, i) => <DuoRow key={d.playerIds.join()} duo={d} players={players} rank={i + 1} />)}</ul>
              )}
              {others.length > 0 && (
                <div className="mt-3">
                  <button type="button" className="min-h-9 text-sm text-primary hover:underline" onClick={() => setShowAll(v => !v)}>
                    {showAll ? 'Hide' : 'Show'} {others.length} duos with fewer matches
                  </button>
                  {showAll && <ul className="divide-y">{others.map(d => <DuoRow key={d.playerIds.join()} duo={d} players={players} rank={0} />)}</ul>}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
