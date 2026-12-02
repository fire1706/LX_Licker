'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Crown } from 'lucide-react';
import { Player } from '@/types';
import { cn } from '@/lib/utils';
import PlayerAvatar from '@/components/PlayerAvatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

/** Fetch JSON, re-fetching when the URL changes. */
export function useJson<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!url);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(url)
      .then(async res => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        return res.json() as Promise<T>;
      })
      .then(json => { if (!cancelled) setData(json); })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [url]);

  return { data, error, loading };
}

export type PlayerMap = Map<string, Player>;

export const playerName = (p?: Pick<Player, 'firstName' | 'nickname'>) => (p ? p.nickname || p.firstName : 'Unknown');

/** Avatar + name, linking to the profile. */
export function PlayerChip({ player, className, avatarClassName }: { player?: Player; className?: string; avatarClassName?: string }) {
  if (!player) return <span className={cn('text-muted-foreground', className)}>Unknown</span>;
  return (
    <Link href={`/players/${player.id}`} className={cn('inline-flex items-center gap-2 min-w-0 hover:underline', className)}>
      <PlayerAvatar player={player} className={cn('h-7 w-7', avatarClassName)} />
      <span className="truncate">{playerName(player)}</span>
    </Link>
  );
}

/** "AB & CD" for a team. */
export function TeamNames({ ids, players, className }: { ids: string[]; players: PlayerMap; className?: string }) {
  return <span className={className}>{ids.map(id => playerName(players.get(id))).join(' & ')}</span>;
}

export interface SeasonOption {
  id: string;
  label: string;
  start: string;
  end: string;
  current: boolean;
  finished: boolean;
  matchCount: number;
  championId: string | null;
}

export interface SeasonsResponse {
  lengthMonths: number;
  minMatches: number;
  seasons: SeasonOption[];
  titles: Record<string, string[]>;
  season: SeasonOption;
  standings: Array<{
    playerId: string; rank: number; elo: number; eloChange: number; wins: number; losses: number;
    goalsFor: number; goalsAgainst: number; matches: number; eligible: boolean;
  }>;
}

export function SeasonSelect({
  seasons, value, onChange, allTimeOption = false, className,
}: { seasons: SeasonOption[]; value: string; onChange: (id: string) => void; allTimeOption?: boolean; className?: string }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={cn('w-[170px] h-9', className)} aria-label="Season">
        <SelectValue placeholder="Season" />
      </SelectTrigger>
      <SelectContent>
        {allTimeOption && <SelectItem value="all">All time</SelectItem>}
        {seasons.map(s => (
          <SelectItem key={s.id} value={s.id}>
            {s.label}{s.current ? ' (current)' : ''}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Crown badge for season champions, e.g. "Season Q3 2026 champion". */
export function SeasonCrowns({ titles, className, showLabel = false }: { titles?: string[]; className?: string; showLabel?: boolean }) {
  if (!titles || titles.length === 0) return null;
  const text = titles.map(t => `Season ${t} champion`).join(' · ');
  if (showLabel) {
    return (
      <div className={cn('flex flex-wrap gap-2', className)}>
        {titles.map(t => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full border border-yellow-500/40 bg-yellow-500/10 px-2.5 py-1 text-xs font-medium">
            <Crown className="h-3.5 w-3.5 text-yellow-600 dark:text-yellow-400 fill-yellow-500" aria-hidden />
            Season {t} champion
          </span>
        ))}
      </div>
    );
  }
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={cn('inline-flex items-center gap-0.5', className)} aria-label={text}>
            <Crown className="h-4 w-4 text-yellow-600 dark:text-yellow-400 fill-yellow-500" aria-hidden />
            {titles.length > 1 && <span className="text-xs font-semibold">×{titles.length}</span>}
          </span>
        </TooltipTrigger>
        <TooltipContent><p>{text}</p></TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground text-center py-8">{children}</p>;
}

export const formatDay = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
