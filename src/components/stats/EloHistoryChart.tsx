'use client';

import { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { LineChart as LineIcon } from 'lucide-react';
import { addDays, startOfMonth } from 'date-fns';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { EmptyState, PlayerMap, SeasonOption, formatDay, playerName, useJson } from './shared';
import PlayerAvatar from '@/components/PlayerAvatar';

type Period = 'month' | 'season' | 'all' | 'custom';

interface EloHistoryResponse {
  playerIds: string[];
  points: Array<{ date: string } & Record<string, number | string>>;
}

// Validated 8-hue categorical palette (light / dark steps). A highlighted player keeps
// its slot until deselected, so colours never repaint when the selection changes.
const MAX_HIGHLIGHTED = 8;
const PALETTE_CSS = `
.elo-viz { --s0:#2a78d6; --s1:#eb6834; --s2:#1baf7a; --s3:#eda100; --s4:#e87ba4; --s5:#008300; --s6:#6250d6; --s7:#e34948; }
.dark .elo-viz { --s0:#3987e5; --s1:#d95926; --s2:#199e70; --s3:#c98500; --s4:#d55181; --s5:#0ca30c; --s6:#9085e9; --s7:#e66767; }
`;
const slotColor = (slot: number) => `var(--s${slot})`;

const toInputDate = (d: Date) => d.toISOString().slice(0, 10);

export default function EloHistoryChart({ players, currentSeason }: { players: PlayerMap; currentSeason?: SeasonOption }) {
  const [period, setPeriod] = useState<Period>('season');
  const [customFrom, setCustomFrom] = useState(() => toInputDate(addDays(new Date(), -30)));
  const [customTo, setCustomTo] = useState(() => toInputDate(new Date()));
  const [slots, setSlots] = useState<Record<string, number>>({});
  const [initialised, setInitialised] = useState(false);

  const url = useMemo(() => {
    const params = new URLSearchParams();
    if (period === 'month') params.set('from', startOfMonth(new Date()).toISOString());
    if (period === 'season') {
      if (!currentSeason) return null;
      params.set('from', currentSeason.start);
    }
    if (period === 'custom') {
      if (!customFrom || !customTo) return null;
      params.set('from', new Date(`${customFrom}T00:00:00`).toISOString());
      params.set('to', addDays(new Date(`${customTo}T00:00:00`), 1).toISOString());
    }
    return `/api/stats/elo-history?${params.toString()}`;
  }, [period, currentSeason, customFrom, customTo]);

  const { data, loading } = useJson<EloHistoryResponse>(url);

  // Ids ordered by latest ELO, highest first.
  const ranked = useMemo(() => {
    if (!data || data.points.length === 0) return data?.playerIds ?? [];
    const last = data.points[data.points.length - 1];
    return [...data.playerIds].sort((a, b) => Number(last[b]) - Number(last[a]));
  }, [data]);

  // Default highlight: current top 5.
  useEffect(() => {
    if (initialised || ranked.length === 0) return;
    setSlots(Object.fromEntries(ranked.slice(0, 5).map((id, i) => [id, i])));
    setInitialised(true);
  }, [ranked, initialised]);

  const toggle = (id: string) => {
    setSlots(current => {
      if (id in current) {
        const { [id]: _removed, ...rest } = current;
        return rest;
      }
      const used = new Set(Object.values(current));
      const free = Array.from({ length: MAX_HIGHLIGHTED }, (_, i) => i).find(i => !used.has(i));
      if (free === undefined) return current;
      return { ...current, [id]: free };
    });
  };

  const highlighted = ranked.filter(id => id in slots);
  const muted = ranked.filter(id => !(id in slots));
  const hasMatches = (data?.points.length ?? 0) > 1;

  return (
    <Card className="elo-viz">
      <style>{PALETTE_CSS}</style>
      <CardHeader className="space-y-3">
        <div>
          <CardTitle className="flex items-center gap-2"><LineIcon className="h-5 w-5" /> ELO over time</CardTitle>
          <CardDescription>All-time ELO of every active player, at the end of each match day. Tap names to highlight (up to {MAX_HIGHLIGHTED}).</CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([['month', 'This month'], ['season', 'This season'], ['all', 'All time'], ['custom', 'Custom']] as const).map(([p, label]) => (
            <Button key={p} size="sm" variant={period === p ? 'default' : 'outline'} onClick={() => setPeriod(p)}>{label}</Button>
          ))}
        </div>
        {period === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-2">From <Input type="date" value={customFrom} max={customTo} onChange={e => setCustomFrom(e.target.value)} className="h-9 w-[150px]" /></label>
            <label className="flex items-center gap-2">To <Input type="date" value={customTo} min={customFrom} onChange={e => setCustomTo(e.target.value)} className="h-9 w-[150px]" /></label>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && !data ? (
          <Skeleton className="h-72 w-full" />
        ) : !data || !hasMatches ? (
          <EmptyState>No matches in this period.</EmptyState>
        ) : (
          <div className={cn('h-72 w-full -ml-2', loading && 'opacity-60')}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.6} vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={d => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                  stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} minTickGap={24}
                />
                <YAxis
                  domain={[(min: number) => Math.floor((min - 5) / 50) * 50, (max: number) => Math.ceil((max + 5) / 50) * 50]}
                  allowDecimals={false}
                  tickFormatter={v => Math.round(v).toString()}
                  stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} width={44}
                />
                <Tooltip
                  cursor={{ stroke: 'hsl(var(--muted-foreground))', strokeDasharray: '3 3' }}
                  content={({ active, label, payload }) => {
                    if (!active || !payload) return null;
                    const rows = payload
                      .filter(p => typeof p.dataKey === 'string' && p.dataKey in slots)
                      .sort((a, b) => Number(b.value) - Number(a.value));
                    return (
                      <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-md">
                        <p className="mb-1 font-medium">{formatDay(String(label))}</p>
                        {rows.length === 0 && <p className="text-muted-foreground">Highlight players to see values</p>}
                        {rows.map(p => (
                          <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
                            <span className="flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full" style={{ background: slotColor(slots[String(p.dataKey)]) }} />
                              {playerName(players.get(String(p.dataKey)))}
                            </span>
                            <span className="tabular-nums font-medium">{Math.round(Number(p.value))}</span>
                          </div>
                        ))}
                      </div>
                    );
                  }}
                />
                {muted.map(id => (
                  <Line key={id} dataKey={id} type="monotone" stroke="hsl(var(--muted-foreground))" strokeOpacity={0.35}
                    strokeWidth={1} dot={false} activeDot={false} isAnimationActive={false} />
                ))}
                {highlighted.map(id => (
                  <Line key={id} dataKey={id} type="monotone" stroke={slotColor(slots[id])} strokeWidth={2}
                    dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: 'hsl(var(--background))' }} isAnimationActive={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Legend + selector */}
        {ranked.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {ranked.map(id => {
              const on = id in slots;
              const last = data?.points[data.points.length - 1]?.[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggle(id)}
                  aria-pressed={on}
                  className={cn(
                    'inline-flex min-h-11 md:min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors',
                    on ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full border"
                    style={on ? { background: slotColor(slots[id]), borderColor: 'transparent' } : undefined}
                  />
                  {players.get(id) && <PlayerAvatar player={players.get(id)!} className="h-6 w-6 border" />}
                  {playerName(players.get(id))}
                  {last !== undefined && <span className="tabular-nums text-xs text-muted-foreground">{Math.round(Number(last))}</span>}
                </button>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
