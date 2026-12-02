'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity as ActivityIcon, CalendarDays, Clock, Medal } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, PlayerChip, PlayerMap, formatDay, useJson } from './shared';

interface Activity {
  totalMatches: number;
  matchesThisMonth: number;
  perDay: Array<{ date: string; count: number }>;
  perWeekday: Array<{ day: string; count: number }>;
  perHour: Array<{ hour: number; count: number }>;
  mostActiveThisMonth: Array<{ playerId: string; count: number }>;
  mostActiveByMonth: Array<{ month: string; label: string; playerId: string | null; count: number }>;
}

// Single-series bar charts: one hue (validated slot 1), legend not needed - the title names it.
const BAR = 'var(--activity-bar)';
const BAR_CSS = `.activity-viz { --activity-bar:#2a78d6 } .dark .activity-viz { --activity-bar:#3987e5 }`;

function CountTooltip({ active, payload, label, format }: {
  active?: boolean; payload?: Array<{ value?: number | string }>; label?: string | number; format: (l: string | number) => string;
}) {
  if (!active || !payload?.length) return null;
  const n = Number(payload[0].value);
  return (
    <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-md">
      <p className="font-medium">{format(label ?? '')}</p>
      <p className="tabular-nums">{n} match{n === 1 ? '' : 'es'}</p>
    </div>
  );
}

function SimpleBars<T extends object>({ data, xKey, tickFormatter, tooltipLabel, minTickGap = 4 }: {
  data: T[]; xKey: keyof T & string; tickFormatter?: (v: string | number) => string;
  tooltipLabel: (l: string | number) => string; minTickGap?: number;
}) {
  return (
    <div className="h-48 w-full -ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={2}>
          <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey={xKey} tickFormatter={tickFormatter} stroke="hsl(var(--muted-foreground))" fontSize={11}
            tickLine={false} axisLine={false} minTickGap={minTickGap} interval="preserveStartEnd" />
          <YAxis allowDecimals={false} stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} width={28} />
          <Tooltip cursor={{ fill: 'hsl(var(--muted))', opacity: 0.5 }} content={<CountTooltip format={tooltipLabel} />} />
          <Bar dataKey="count" fill={BAR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function ActivityPanel({ players }: { players: PlayerMap }) {
  const { data: a } = useJson<Activity>('/api/stats/activity');
  if (!a) return <Skeleton className="h-96 w-full" />;
  if (a.totalMatches === 0) return <EmptyState>No matches recorded yet.</EmptyState>;

  const top = a.mostActiveThisMonth[0];
  const busiestHour = [...a.perHour].sort((x, y) => y.count - x.count)[0];
  const busiestWeekday = [...a.perWeekday].sort((x, y) => y.count - x.count)[0];
  const hours = a.perHour.filter(h => h.count > 0 || (h.hour >= 8 && h.hour <= 19));

  return (
    <div className="activity-viz space-y-4">
      <style>{BAR_CSS}</style>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Matches this month</p><p className="text-2xl font-bold tabular-nums">{a.matchesThisMonth}</p></div>
        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Busiest weekday</p><p className="text-2xl font-bold">{busiestWeekday.day}</p></div>
        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Busiest hour</p><p className="text-2xl font-bold tabular-nums">{String(busiestHour.hour).padStart(2, '0')}:00</p></div>
        <div className="rounded-lg border p-3 min-w-0">
          <p className="text-xs text-muted-foreground">Most active this month</p>
          {top ? <PlayerChip player={players.get(top.playerId)} className="mt-1 font-semibold" /> : <p className="text-2xl font-bold">–</p>}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base"><ActivityIcon className="h-5 w-5" /> Matches per day</CardTitle>
          <CardDescription>Last {a.perDay.length} days.</CardDescription>
        </CardHeader>
        <CardContent>
          <SimpleBars data={a.perDay} xKey="date" minTickGap={24}
            tickFormatter={d => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
            tooltipLabel={d => formatDay(String(d))} />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="h-5 w-5" /> Per weekday</CardTitle>
            <CardDescription>All matches.</CardDescription>
          </CardHeader>
          <CardContent><SimpleBars data={a.perWeekday} xKey="day" tooltipLabel={d => String(d)} /></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><Clock className="h-5 w-5" /> Busiest hours</CardTitle>
            <CardDescription>Hour the match was recorded.</CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleBars data={hours} xKey="hour" tickFormatter={h => `${h}h`} tooltipLabel={h => `${String(h).padStart(2, '0')}:00–${String(Number(h) + 1).padStart(2, '0')}:00`} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base"><Medal className="h-5 w-5" /> Most active player of the month</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {a.mostActiveByMonth.map(m => (
              <li key={m.month} className="flex items-center gap-3 py-2">
                <span className="w-20 shrink-0 text-sm font-medium">{m.label}</span>
                {m.playerId ? <PlayerChip player={players.get(m.playerId)} className="mr-auto text-sm" /> : <span className="mr-auto text-sm text-muted-foreground">No matches</span>}
                {m.playerId && <span className="text-sm tabular-nums text-muted-foreground">{m.count} matches</span>}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
