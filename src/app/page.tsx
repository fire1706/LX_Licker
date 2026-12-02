
'use client';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import PlayerAvatar from '@/components/PlayerAvatar';
import SuggestMatchupsDialog from '@/components/SuggestMatchupsDialog';
import { Skeleton } from '@/components/ui/skeleton';
import Link from 'next/link';
import { useState, useMemo, useEffect, useCallback } from 'react';
import { PlayerWithOptionalStats, Tournament } from '@/types';
import { Button } from '@/components/ui/button';
import { Crown, Trophy, ThumbsDown, TrendingUp, Target, ArrowUpDown, ArrowUp, ArrowDown, EyeOff, Skull, Flame, Snowflake, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import DashboardCharts from '@/components/DashboardCharts';
import IdleScreen from '@/components/IdleScreen';
import { SeasonCrowns, SeasonSelect, SeasonsResponse } from '@/components/stats/shared';

type FilterType = 'all' | 'season' | 'year' | 'month' | 'week';

type SortKey = keyof PlayerWithOptionalStats | 'winRatio' | 'goalDifference' | 'name' | 'elo';
type SortDirection = 'asc' | 'desc';

const LegendItem = ({ icon: Icon, label, className }: { icon: React.ElementType, label: string, className: string }) => (
    <div className="flex items-center gap-2">
        <Icon className={cn("w-5 h-5", className)} />
        <span>{label}</span>
    </div>
);

const SortableHeader = ({
  sortKey,
  children,
  currentSort,
  onSort,
  className,
  disabled = false,
}: {
  sortKey: SortKey,
  children: React.ReactNode,
  currentSort: { key: SortKey; direction: SortDirection },
  onSort: (key: SortKey) => void,
  className?: string,
  disabled?: boolean,
}) => {
  const isSorted = currentSort.key === sortKey;
  const Icon = isSorted ? (currentSort.direction === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
  
  return (
    <div 
        className={cn("flex items-center justify-center cursor-pointer hover:text-primary p-2 rounded-md", disabled && "cursor-not-allowed opacity-50", isSorted && "text-primary font-bold", className)} 
        onClick={() => !disabled && onSort(sortKey)}
    >
      <div className="flex items-center justify-center gap-1 text-sm font-medium">
        {children}
        {!disabled && <Icon className={cn("h-4 w-4", !isSorted && "text-muted-foreground")} />}
      </div>
    </div>
  );
};
const FilterButton = ({ filterType, label, currentFilter, setFilter }: { filterType: FilterType, label: string, currentFilter: FilterType, setFilter: (f: FilterType) => void }) => (
  <Button
    variant={currentFilter === filterType ? 'default' : 'outline'}
    size="sm"
    onClick={() => setFilter(filterType)}
  >
    {label}
  </Button>
);


export default function Home() {
  const [data, setData] = useState<PlayerWithOptionalStats[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<FilterType>('all');
  const [sortConfig, setSortConfig] = useState<{ key: SortKey, direction: SortDirection }>({ key: 'elo', direction: 'desc' });
  const [hideInactive, setHideInactive] = useState(true);
  const [lastTournamentWinners, setLastTournamentWinners] = useState<string[]>([]);
  const [seasonInfo, setSeasonInfo] = useState<SeasonsResponse | null>(null);
  const [seasonId, setSeasonId] = useState<string | null>(null);

  const fetchData = useCallback(async (period: FilterType, season: string | null) => {
    setIsLoading(true);
    try {
        const seasonParam = period === 'season' && season ? `&season=${encodeURIComponent(season)}` : '';
        const res = await fetch(`/api/stats/dashboard?period=${period}${seasonParam}`);
        if (!res.ok) {
            throw new Error('Failed to fetch stats');
        }
        const stats = await res.json();
        setData(stats);
    } catch (error) {
        console.error("Failed to fetch dashboard data:", error);
        setData([]);
    } finally {
        setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(filter, seasonId);
  }, [filter, seasonId, fetchData]);

  useEffect(() => {
    fetch('/api/stats/seasons')
      .then(res => (res.ok ? res.json() : null))
      .then((info: SeasonsResponse | null) => {
        if (!info) return;
        setSeasonInfo(info);
        setSeasonId(current => current ?? info.season.id);
      })
      .catch(e => console.error('Could not fetch seasons', e));
  }, []);

  useEffect(() => {
    async function fetchLastTournamentWinner() {
        try {
            const res = await fetch('/api/tournaments');
            if (res.ok) {
                const tournaments: Tournament[] = await res.json();
                const completed = tournaments.filter(t => t.status === 'completed' && t.winner);
                if (completed.length > 0) {
                    completed.sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
                    const lastWinner = completed[0];
                    const winningTeam = lastWinner.teams.find(t => t.name === lastWinner.winner);
                    if (winningTeam) {
                        setLastTournamentWinners([winningTeam.player1, winningTeam.player2]);
                    }
                }
            }
        } catch(e) {
            console.error("Could not fetch last tournament winner", e);
        }
    }
    fetchLastTournamentWinner();
  }, []); // Runs once — tournament winner doesn't change during a session


  const { rankedPlayers, statLeaders, topEloPlayerId, bottomEloPlayerId } = useMemo(() => {
    
    let playersToList = Array.isArray(data) ? [...data] : [];

    // Filter for active players only when in 'all time' view.
    // Periodic views are already filtered by the API.
    if (filter === 'all') {
      playersToList = playersToList.filter(p => (p.status ?? 'active') === 'active');
    }

    if (hideInactive) {
        playersToList = playersToList.filter(p => (p.wins ?? 0) + (p.losses ?? 0) >= 5);
    }

    const leaders = {
      mostWins: { id: '', value: -1 },
      mostLosses: { id: '', value: -1 },
      bestGd: { id: '', value: -Infinity },
      mostGoals: { id: '', value: -1 },
    };

    let topPlayerId = null;
    let bottomPlayerId = null;

    if (playersToList.length > 0) {
      let maxElo = -Infinity;
      let minElo = Infinity;
      playersToList.forEach(p => {
        const wins = p.wins ?? 0;
        const losses = p.losses ?? 0;
        const gf = p.goalsFor ?? 0;
        const ga = p.goalsAgainst ?? 0;
        const gd = gf - ga;

        if (wins > leaders.mostWins.value) leaders.mostWins = { id: p.id, value: wins };
        if (losses > leaders.mostLosses.value) leaders.mostLosses = { id: p.id, value: losses };
        if (gd > leaders.bestGd.value) leaders.bestGd = { id: p.id, value: gd };
        if (gf > leaders.mostGoals.value) leaders.mostGoals = { id: p.id, value: gf };

        if (filter === 'all' || filter === 'season') {
          if ((p.elo ?? 0) > maxElo) {
            maxElo = p.elo!;
            topPlayerId = p.id;
          }
          if ((p.elo ?? 0) < minElo) {
             minElo = p.elo!;
             bottomPlayerId = p.id;
          }
        }
      });
    }
    
    const sortKey = (filter !== 'all' && sortConfig.key === 'elo') ? 'eloChange' : sortConfig.key;

    const sorted = [...playersToList].sort((a, b) => {
        let aVal: string | number = 0;
        let bVal: string | number = 0;

        const getSortableValue = (player: PlayerWithOptionalStats, key: SortKey) => {
          const wins = player.wins ?? 0;
          const losses = player.losses ?? 0;
          const totalGames = wins + losses;

          switch (key) {
            case 'winRatio':
              return totalGames > 0 ? wins / totalGames : 0;
            case 'goalDifference':
              return (player.goalsFor ?? 0) - (player.goalsAgainst ?? 0);
            case 'name':
              return `${player.firstName} ${player.lastName}`;
            default:
              return player[key as keyof PlayerWithOptionalStats] as number || 0;
          }
        }
        
        aVal = getSortableValue(a, sortKey);
        bVal = getSortableValue(b, sortKey);

        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        
        // Secondary sort by ELO if primary values are equal (for 'all' time view)
        if (filter === 'all') {
          return (b.elo ?? 0) - (a.elo ?? 0);
        }
        return 0;
    });

    return { 
        rankedPlayers: sorted, 
        statLeaders: leaders,
        topEloPlayerId: topPlayerId,
        bottomEloPlayerId: bottomPlayerId,
    };

  }, [data, sortConfig, hideInactive, filter]);


  const handleSort = (key: SortKey) => {
    setSortConfig(current => {
      if (current.key === key) {
        return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'desc' };
    });
  };


  
  // Week/month/year show ELO +/-; the season view shows the season ELO (everyone starts at 1200).
  const isPeriodicView = filter !== 'all' && filter !== 'season';
  const isRankingView = filter === 'all' || filter === 'season';
  const selectedSeason = seasonInfo?.seasons.find(s => s.id === seasonId);

  return (
    <div className="container mx-auto p-4 md:p-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-4">
        <h1 className="text-2xl font-bold font-headline">Player Dashboard</h1>
        <div className="flex flex-wrap items-center gap-2">
            <FilterButton filterType="week" label="Week" currentFilter={filter} setFilter={setFilter} />
            <FilterButton filterType="month" label="Month" currentFilter={filter} setFilter={setFilter} />
            <FilterButton filterType="year" label="Year" currentFilter={filter} setFilter={setFilter} />
            <FilterButton filterType="season" label="Season" currentFilter={filter} setFilter={setFilter} />
            <FilterButton filterType="all" label="All Time" currentFilter={filter} setFilter={setFilter} />
        </div>
      </div>

      {filter === 'season' && seasonInfo && seasonId && (
        <div className="flex flex-wrap items-center gap-3 mb-2">
            <SeasonSelect seasons={seasonInfo.seasons} value={seasonId} onChange={setSeasonId} />
            <p className="text-sm text-muted-foreground">
                {selectedSeason?.finished ? 'Final standings' : 'Season in progress'} · only this season&apos;s matches, everyone starts at 1200
            </p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row justify-between items-center my-6 gap-4">
          <div className="flex items-center space-x-2">
            <Switch id="hide-inactive" checked={hideInactive} onCheckedChange={setHideInactive} />
            <Label htmlFor="hide-inactive" className="text-sm text-muted-foreground">Hide players with less than 5 games</Label>
          </div>
          <SuggestMatchupsDialog allPlayers={data} />
      </div>
      
      {/* Sorting Header */}
      <Card className="mb-4 hidden md:flex">
        <CardContent className="flex items-center justify-between p-2 text-muted-foreground">
            <div className="w-12 text-center text-sm font-medium">Rank</div>
            <div className="w-[calc(50%-48px)] pl-4 text-sm font-medium">Player</div>
            <div className="grid grid-cols-7 w-1/2">
                <SortableHeader sortKey="elo" currentSort={sortConfig} onSort={handleSort}>
                    {isPeriodicView ? 'ELO +/-' : 'ELO'}
                </SortableHeader>
                <SortableHeader sortKey="winRatio" currentSort={sortConfig} onSort={handleSort}>W-Ratio</SortableHeader>
                <SortableHeader sortKey="wins" currentSort={sortConfig} onSort={handleSort}>W</SortableHeader>
                <SortableHeader sortKey="losses" currentSort={sortConfig} onSort={handleSort}>L</SortableHeader>
                <SortableHeader sortKey="goalsFor" currentSort={sortConfig} onSort={handleSort}>GF</SortableHeader>
                <SortableHeader sortKey="goalsAgainst" currentSort={sortConfig} onSort={handleSort}>GA</SortableHeader>
                <SortableHeader sortKey="goalDifference" currentSort={sortConfig} onSort={handleSort}>GD</SortableHeader>
            </div>
        </CardContent>
      </Card>

      <div className="space-y-2">
        <TooltipProvider>
            {isLoading ? (
              Array.from({ length: 3 }).map((_, index) => (
                <Card key={index}><CardContent className="p-4"><Skeleton className="h-16 w-full" /></CardContent></Card>
              ))
            ) : rankedPlayers.length === 0 ? (
                <Card>
                    <CardContent className="h-48 flex flex-col items-center justify-center gap-2 text-center p-4">
                        <EyeOff className="w-10 h-10 text-muted-foreground" />
                        <p className="text-muted-foreground">
                            {hideInactive ? "No players meet the criteria (5+ games)." : "No matches played in this period."}
                        </p>
                    </CardContent>
                </Card>
            ) : (
                rankedPlayers.map((player, index) => {
                    const pWins = player.wins ?? 0;
                    const pLosses = player.losses ?? 0;
                    const pGoalsFor = player.goalsFor ?? 0;
                    const pGoalsAgainst = player.goalsAgainst ?? 0;

                    const totalGames = pWins + pLosses;
                    const winRatio = totalGames > 0 ? (pWins / totalGames * 100).toFixed(0) : '0';
                    const goalDifference = pGoalsFor - pGoalsAgainst;
                    
                    const rank = index + 1;
                    const eloValue = isPeriodicView ? (player.eloChange ?? 0) : (player.elo ?? 1200);

                    const isTopPlayer = isRankingView && player.id === topEloPlayerId;
                    const isBottomPlayer = isRankingView && player.id === bottomEloPlayerId;
                    const isOnWinStreak = filter === 'all' && (player.currentWinStreak ?? 0) >= 3;
                    const isOnLossStreak = filter === 'all' && (player.currentLossStreak ?? 0) >= 3;
                    const isLastWinner = lastTournamentWinners.includes(player.id);

                    return (
                        <Card key={player.id} className={cn("transition-all hover:shadow-lg", isTopPlayer && "border-primary border-2", isBottomPlayer && "border-destructive border-2")}>
                            <Link href={`/players/${player.id}`} className="block hover:bg-muted/30">
                                <CardContent className="p-3 flex items-center gap-3">
                                    {/* Rank */}
                                    <div className="flex flex-col items-center justify-center w-10 text-center">
                                        <span className={cn("text-2xl font-bold", isTopPlayer ? "text-primary" : "text-muted-foreground", isBottomPlayer && "text-destructive")}>{rank}</span>
                                    </div>
                                    
                                    <PlayerAvatar player={player} className="h-12 w-12" />

                                    {/* Player Info - Combined for Mobile and Desktop */}
                                    <div className="flex-1 grid grid-cols-2 md:grid-cols-1">
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <p className={cn("font-semibold text-lg", isTopPlayer && "text-primary", isBottomPlayer && "text-destructive")}>
                                                    {player.nickname || player.firstName}
                                                </p>
                                                <span className="text-xs text-muted-foreground">{player.acronym}</span>
                                                <SeasonCrowns titles={player.seasonTitles} />
                                            </div>
                                            {/* Form Guide - last 5 results */}
                                            {player.form && player.form.length > 0 && (
                                                <div className="flex items-center gap-1 mt-1">
                                                    {player.form.map((result, i) => (
                                                        <div
                                                            key={i}
                                                            className={cn(
                                                                "w-2.5 h-2.5 rounded-full",
                                                                result === 'W' ? "bg-green-400" : "bg-red-400"
                                                            )}
                                                            title={result === 'W' ? 'Win' : 'Loss'}
                                                        />
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                         <div className="md:hidden flex flex-col items-end justify-center">
                                            <p className={cn("font-bold text-xl", isPeriodicView && (eloValue > 0 ? "text-green-600 dark:text-green-400" : eloValue < 0 ? "text-red-600 dark:text-red-400" : ""))}>
                                                {isPeriodicView ? `${eloValue > 0 ? '+' : ''}${eloValue.toFixed(0)}` : Math.round(eloValue)}
                                            </p>
                                            <p className="text-xs text-muted-foreground">{pWins}W / {pLosses}L</p>
                                        </div>
                                    </div>
                                    
                                    {/* Medals for Desktop */}
                                    <div className="hidden md:flex flex-1 items-center gap-2">
                                        {isLastWinner && (
                                            <Tooltip>
                                                <TooltipTrigger><Star className="w-5 h-5 text-yellow-600 dark:text-yellow-400 fill-yellow-400" /></TooltipTrigger>
                                                <TooltipContent><p>Last Tournament Winner</p></TooltipContent>
                                            </Tooltip>
                                        )}
                                        {isTopPlayer && (
                                            <Tooltip>
                                                <TooltipTrigger><Crown className="w-5 h-5 text-primary" /></TooltipTrigger>
                                                <TooltipContent><p>Top Ranked Player (by ELO)</p></TooltipContent>
                                            </Tooltip>
                                        )}
                                         {isBottomPlayer && (
                                            <Tooltip>
                                                <TooltipTrigger><Skull className="w-5 h-5 text-destructive" /></TooltipTrigger>
                                                <TooltipContent><p>Bottom Ranked Player (by ELO)</p></TooltipContent>
                                            </Tooltip>
                                        )}
                                         {isOnWinStreak && (
                                            <Tooltip>
                                                <TooltipTrigger><Flame className="w-5 h-5 text-orange-600 dark:text-orange-400" /></TooltipTrigger>
                                                <TooltipContent><p>On Fire! ({player.currentWinStreak} wins in a row)</p></TooltipContent>
                                            </Tooltip>
                                        )}
                                         {isOnLossStreak && (
                                            <Tooltip>
                                                <TooltipTrigger><Snowflake className="w-5 h-5 text-blue-600 dark:text-blue-400" /></TooltipTrigger>
                                                <TooltipContent><p>Cold Streak ({player.currentLossStreak} losses in a row)</p></TooltipContent>
                                            </Tooltip>
                                        )}
                                        {player.id === statLeaders.mostWins.id && statLeaders.mostWins.value > 0 && (
                                            <Tooltip>
                                                <TooltipTrigger><Trophy className="w-5 h-5 text-green-600 dark:text-green-400" /></TooltipTrigger>
                                                <TooltipContent><p>Most Wins</p></TooltipContent>
                                            </Tooltip>
                                        )}
                                        {player.id === statLeaders.mostLosses.id && statLeaders.mostLosses.value > 0 &&(
                                            <Tooltip>
                                                <TooltipTrigger><ThumbsDown className="w-5 h-5 text-red-600 dark:text-red-400" /></TooltipTrigger>
                                                <TooltipContent><p>Most Losses</p></TooltipContent>
                                            </Tooltip>
                                        )}
                                        {player.id === statLeaders.mostGoals.id && statLeaders.mostGoals.value > 0 && (
                                            <Tooltip>
                                                <TooltipTrigger><Target className="w-5 h-5 text-blue-600 dark:text-blue-400" /></TooltipTrigger>
                                                <TooltipContent><p>Most Goals For</p></TooltipContent>
                                            </Tooltip>
                                        )}
                                        {player.id === statLeaders.bestGd.id && statLeaders.bestGd.value > 0 && (
                                            <Tooltip>
                                                <TooltipTrigger><TrendingUp className="w-5 h-5 text-purple-600 dark:text-purple-400" /></TooltipTrigger>
                                                <TooltipContent><p>Best Goal Difference</p></TooltipContent>
                                            </Tooltip>
                                        )}
                                    </div>
                                    
                                    {/* Stats for larger screens */}
                                    <div className="hidden md:grid grid-cols-7 w-1/2 text-center text-sm">
                                        <div className={cn("font-bold text-lg", isPeriodicView && (eloValue > 0 ? "text-green-600 dark:text-green-400" : eloValue < 0 ? "text-red-600 dark:text-red-400" : ""))}>
                                            {isPeriodicView ? `${eloValue > 0 ? '+' : ''}${eloValue.toFixed(1)}` : Math.round(eloValue)}
                                        </div>
                                        <div>{winRatio}%</div>
                                        <div className="font-medium text-green-600 dark:text-green-400">{pWins}</div>
                                        <div className="font-medium text-red-600 dark:text-red-400">{pLosses}</div>
                                        <div className="font-medium">{pGoalsFor}</div>
                                        <div className="font-medium">{pGoalsAgainst}</div>
                                        <div className={cn("font-semibold", goalDifference > 0 ? "text-green-600 dark:text-green-400" : goalDifference < 0 ? "text-red-600 dark:text-red-400" : "")}>
                                          {goalDifference > 0 ? `+${goalDifference}` : goalDifference}
                                        </div>
                                    </div>
                                </CardContent>
                            </Link>
                        </Card>
                    );
                })
            )}
        </TooltipProvider>
      </div>

      <div className="mt-6">
        <DashboardCharts players={rankedPlayers} isLoading={isLoading} filter={filter} />
      </div>

      <Card className="mt-6">
        <CardHeader>
            <CardTitle className="text-lg">Medal Legend</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4 text-sm text-muted-foreground">
            <LegendItem icon={Star} label="Last Winner" className="text-yellow-600 dark:text-yellow-400" />
            <LegendItem icon={Crown} label="Season Champion" className="text-yellow-600 dark:text-yellow-400 fill-yellow-500" />
            <LegendItem icon={Crown} label="Top Ranked" className="text-primary" />
            <LegendItem icon={Trophy} label="Most Wins" className="text-green-600 dark:text-green-400" />
            <LegendItem icon={Target} label="Most Goals" className="text-blue-600 dark:text-blue-400" />
            <LegendItem icon={TrendingUp} label="Best Goal Diff" className="text-purple-600 dark:text-purple-400" />
            <LegendItem icon={ThumbsDown} label="Most Losses" className="text-red-600 dark:text-red-400" />
        </CardContent>
      </Card>

      {/* Idle attract screen — shows after 2 minutes of inactivity */}
      <IdleScreen players={rankedPlayers} isLoading={isLoading} />
    </div>
  );
}
