'use client';

import { Flame, Zap, CalendarDays, TrendingUp, Ban, Scale, Target, Snowflake, Info } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import PlayerAvatar from '@/components/PlayerAvatar';
import { EmptyState, PlayerChip, PlayerMap, TeamNames, formatDay, useJson } from './shared';

interface MatchRef { matchId: string; date: string; team1: string[]; team2: string[]; team1Score: number; team2Score: number }
interface Records {
  totalMatches: number;
  biggestWins: Array<MatchRef & { margin: number }>;
  biggestUpsets: Array<MatchRef & { winnerWinProbability: number }>;
  longestWinStreaks: Array<{ playerId: string; streak: number; current: number }>;
  longestLossStreaks: Array<{ playerId: string; streak: number }>;
  mostMatchesInADay: Array<{ playerId: string; date: string; count: number }>;
  busiestDays: Array<{ date: string; count: number }>;
  highestElo: Array<{ playerId: string; elo: number; date: string }>;
  whitewashes: { count: number; recent: MatchRef[] };
  averageMargin: number;
  averageTotalGoals: number;
  closeMatchShare: number;
  playerGoalStats: Array<{
    playerId: string; matches: number; avgGoalDiff: number; closeMatches: number; closeWins: number;
    closeWinRate: number | null; whitewashesGiven: number; whitewashesTaken: number;
  }>;
}

/** Winner first: "AB & CD 11–0 EF & GH" */
function MatchLine({ m, players }: { m: MatchRef; players: PlayerMap }) {
  const t1Won = m.team1Score > m.team2Score;
  const [w, l] = t1Won ? [m.team1, m.team2] : [m.team2, m.team1];
  const [ws, ls] = t1Won ? [m.team1Score, m.team2Score] : [m.team2Score, m.team1Score];
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <div className="flex shrink-0 -space-x-2">
        {w.map(id => { const p = players.get(id); return p ? <PlayerAvatar key={id} player={p} className="h-7 w-7" /> : null; })}
      </div>
      <div className="min-w-0">
      <p className="truncate">
        <TeamNames ids={w} players={players} className="font-medium" />{' '}
        <span className="tabular-nums font-semibold">{ws}–{ls}</span>{' '}
        <TeamNames ids={l} players={players} className="text-muted-foreground" />
      </p>
      <p className="text-xs text-muted-foreground">{formatDay(m.date)}</p>
      </div>
    </div>
  );
}

function RecordCard({ icon: Icon, title, description, children, className }: {
  icon: React.ElementType; title: string; description?: string; children: React.ReactNode; className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Icon className="h-5 w-5" /> {title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Tile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

export default function RecordsPanel({ players }: { players: PlayerMap }) {
  const { data: r } = useJson<Records>('/api/stats/records');
  if (!r) return <Skeleton className="h-96 w-full" />;
  if (r.totalMatches === 0) return <EmptyState>No matches recorded yet.</EmptyState>;

  const goalStats = r.playerGoalStats.filter(g => players.get(g.playerId)?.status !== 'retired');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Matches" value={r.totalMatches} />
        <Tile label="Avg goal margin" value={r.averageMargin.toFixed(1)} />
        <Tile label="Close matches (≤2)" value={`${r.closeMatchShare.toFixed(0)}%`} />
        <Tile label="Whitewashes (x–0)" value={r.whitewashes.count} />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <RecordCard icon={Zap} title="Biggest wins" description="Largest goal margin.">
          <ul className="space-y-2">
            {r.biggestWins.map(m => (
              <li key={m.matchId} className="flex items-center justify-between gap-3">
                <MatchLine m={m} players={players} />
                <span className="text-sm font-semibold tabular-nums">+{m.margin}</span>
              </li>
            ))}
          </ul>
        </RecordCard>

        <RecordCard icon={TrendingUp} title="Biggest upsets"
          description="Wins by the lower-rated team, by pre-match win chance.">
          {r.biggestUpsets.length === 0 ? <EmptyState>No upsets yet.</EmptyState> : (
            <ul className="space-y-2">
              {r.biggestUpsets.map(m => (
                <li key={m.matchId} className="flex items-center justify-between gap-3">
                  <MatchLine m={m} players={players} />
                  <span className="text-xs text-muted-foreground whitespace-nowrap">{m.winnerWinProbability.toFixed(0)}% chance</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 flex gap-1.5 text-xs text-muted-foreground">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden />
            In-game comebacks can&apos;t be detected: only final scores are recorded, so upsets are the closest honest measure.
          </p>
        </RecordCard>

        <RecordCard icon={Flame} title="Longest win streaks">
          <ul className="space-y-2">
            {r.longestWinStreaks.map(s => (
              <li key={s.playerId} className="flex items-center justify-between gap-3">
                <PlayerChip player={players.get(s.playerId)} className="text-sm" />
                <span className="text-sm">
                  <span className="font-semibold tabular-nums">{s.streak}</span>
                  {s.current === s.streak && s.current > 0 && <span className="ml-2 text-xs text-orange-600 dark:text-orange-400">ongoing</span>}
                </span>
              </li>
            ))}
          </ul>
          {r.longestLossStreaks.length > 0 && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Snowflake className="h-3.5 w-3.5" aria-hidden /> Longest losing run: {r.longestLossStreaks[0].streak}
              {' '}({players.get(r.longestLossStreaks[0].playerId)?.firstName ?? '?'})
            </p>
          )}
        </RecordCard>

        <RecordCard icon={CalendarDays} title="Most matches in a day">
          <ul className="space-y-2">
            {r.mostMatchesInADay.map(s => (
              <li key={s.playerId} className="flex items-center justify-between gap-3">
                <PlayerChip player={players.get(s.playerId)} className="text-sm" />
                <span className="text-sm text-right">
                  <span className="font-semibold tabular-nums">{s.count}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{formatDay(s.date)}</span>
                </span>
              </li>
            ))}
          </ul>
          {r.busiestDays[0] && (
            <p className="mt-3 text-xs text-muted-foreground">
              Busiest day overall: {formatDay(r.busiestDays[0].date)} with {r.busiestDays[0].count} matches.
            </p>
          )}
        </RecordCard>

        <RecordCard icon={TrendingUp} title="Highest ELO ever">
          <ul className="space-y-2">
            {r.highestElo.map(s => (
              <li key={s.playerId} className="flex items-center justify-between gap-3">
                <PlayerChip player={players.get(s.playerId)} className="text-sm" />
                <span className="text-sm text-right">
                  <span className="font-semibold tabular-nums">{Math.round(s.elo)}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{formatDay(s.date)}</span>
                </span>
              </li>
            ))}
          </ul>
        </RecordCard>

        <RecordCard icon={Ban} title="Whitewashes" description="Matches where the losers scored 0.">
          {r.whitewashes.recent.length === 0 ? <EmptyState>No whitewash yet.</EmptyState> : (
            <ul className="space-y-2">
              {r.whitewashes.recent.map(m => <li key={m.matchId}><MatchLine m={m} players={players} /></li>)}
            </ul>
          )}
        </RecordCard>
      </div>

      <RecordCard icon={Scale} title="Goal stats per player"
        description="Close match = decided by 2 goals or fewer. Avg GD = average goal difference per match.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 pr-2 text-left font-medium">Player</th>
                <th className="py-2 px-2 text-right font-medium">Close W-L</th>
                <th className="py-2 px-2 text-right font-medium">Close win %</th>
                <th className="py-2 px-2 text-right font-medium">Avg GD</th>
                <th className="py-2 pl-2 text-right font-medium hidden sm:table-cell"><span className="inline-flex items-center gap-1"><Target className="h-3.5 w-3.5" />x–0 given / taken</span></th>
              </tr>
            </thead>
            <tbody>
              {goalStats.map(g => (
                <tr key={g.playerId} className="border-b last:border-0">
                  <td className="py-2 pr-2 max-w-[150px]"><PlayerChip player={players.get(g.playerId)} /></td>
                  <td className="py-2 px-2 text-right tabular-nums">{g.closeWins}-{g.closeMatches - g.closeWins}</td>
                  <td className="py-2 px-2 text-right font-semibold tabular-nums">{g.closeWinRate === null ? '–' : `${g.closeWinRate.toFixed(0)}%`}</td>
                  <td className={cn('py-2 px-2 text-right tabular-nums', g.avgGoalDiff > 0 ? 'text-green-600 dark:text-green-400' : g.avgGoalDiff < 0 ? 'text-red-600 dark:text-red-400' : '')}>
                    {g.avgGoalDiff > 0 ? '+' : ''}{g.avgGoalDiff.toFixed(1)}
                  </td>
                  <td className="py-2 pl-2 text-right tabular-nums hidden sm:table-cell">{g.whitewashesGiven} / {g.whitewashesTaken}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </RecordCard>
    </div>
  );
}
