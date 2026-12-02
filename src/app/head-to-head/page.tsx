
'use client';

import { useState, useEffect, useCallback } from 'react';
import { useData } from '@/context/DataContext';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Swords, Users, Loader2, Trophy, Handshake, TrendingUp, TrendingDown, RefreshCw, Target, Shield, ArrowUpDown, Info, Flame, CalendarDays } from 'lucide-react';
import { Player, Rivalry } from '@/types';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip as ChartTooltip } from 'recharts';
import { ChartConfig, ChartContainer, ChartTooltipContent } from '@/components/ui/chart';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { format } from 'date-fns';
import PlayerAvatar, { PlayerOption } from '@/components/PlayerAvatar';
import TeamAvatar from '@/components/TeamAvatar';
import HeadToHeadForm, { FormEntry } from '@/components/stats/HeadToHeadForm';


type PlayerH2HStats = {
  type: 'players';
  summary: {
    totalMatchesAgainst: number;
    player1Wins: number;
    player2Wins: number;
    player1GoalsFor: number;
    player1GoalsAgainst: number;
    player2GoalsFor: number;
    player2GoalsAgainst: number;
    player1CleanSheets: number;
    player2CleanSheets: number;
    netEloExchange: number;
  };
  matchesAsTeammates: {
    count: number;
    wins: number;
    losses: number;
  };
  recentForm?: FormEntry[];
};

type TeamH2HStats = {
    type: 'teams';
    summary: {
        totalMatches: number;
        team1Wins: number;
        team2Wins: number;
    }
    recentForm?: FormEntry[];
}

type HeadToHeadStats = PlayerH2HStats | TeamH2HStats;

const StatDisplay = ({ icon: Icon, label, value, valueClassName }: { icon: React.ComponentType<{className?: string}>, label: string, value: string | number, valueClassName?: string }) => (
    <div className="flex items-center text-sm">
        <Icon className="w-5 h-5 mr-3 text-muted-foreground" />
        <span className="flex-1">{label}</span>
        <span className={cn("font-bold", valueClassName)}>{value}</span>
    </div>
);

const RivalryCard = ({ rivalry }: { rivalry: Rivalry }) => {
    return (
        <Card className="flex flex-col">
            <CardHeader>
                <div className="flex justify-center items-center gap-2">
                    <PlayerAvatar player={rivalry.player1} className="h-10 w-10" />
                     <span className="font-bold">{rivalry.player1.firstName}</span>
                    <Swords className="w-5 h-5 text-primary" />
                     <span className="font-bold">{rivalry.player2.firstName}</span>
                     <PlayerAvatar player={rivalry.player2} className="h-10 w-10" />
                </div>
            </CardHeader>
            <CardContent className="flex-grow space-y-3 text-center">
                 <p className="text-3xl font-bold">{rivalry.player1Wins} - {rivalry.player2Wins}</p>
                 <p className="text-sm text-muted-foreground">over {rivalry.matchesPlayed} matches</p>
                 <div className="flex items-center justify-center text-xs text-muted-foreground gap-2 pt-2">
                    <CalendarDays className="h-4 w-4"/>
                    <span>Last match: {format(new Date(rivalry.lastMatchDate), 'PP')}</span>
                 </div>
            </CardContent>
        </Card>
    );
};


export default function HeadToHeadPage() {
    const { dataVersion } = useData();
    const [allPlayers, setAllPlayers] = useState<Player[]>([]);
    const [topEloPlayerId, setTopEloPlayerId] = useState<string | null>(null);
    const [bottomEloPlayerId, setBottomEloPlayerId] = useState<string | null>(null);

    const [stats, setStats] = useState<HeadToHeadStats | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isPlayersLoading, setIsPlayersLoading] = useState(true);
    const [topRivalries, setTopRivalries] = useState<Rivalry[]>([]);
    const [isRivalriesLoading, setIsRivalriesLoading] = useState(true);

    // Player vs Player state
    const [p1, setP1] = useState<string | null>(null);
    const [p2, setP2] = useState<string | null>(null);

    // Team vs Team state
    const [t1p1, setT1P1] = useState<string | null>(null);
    const [t1p2, setT1P2] = useState<string | null>(null);
    const [t2p1, setT2P1] = useState<string | null>(null);
    const [t2p2, setT2P2] = useState<string | null>(null);

    useEffect(() => {
        async function fetchPlayers() {
            setIsPlayersLoading(true);
            try {
                const res = await fetch('/api/stats/dashboard?period=all');
                if (!res.ok) throw new Error('Failed to fetch players');
                const data: Player[] = await res.json();
                setAllPlayers(data);
                if (data.length > 0) {
                  const activePlayers = data.filter(p => p.status === 'active');
                  if (activePlayers.length > 0) {
                    let maxElo = -Infinity, minElo = Infinity;
                    let topId = null, bottomId = null;
                    activePlayers.forEach(p => {
                        if (p.elo > maxElo) {
                            maxElo = p.elo;
                            topId = p.id;
                        }
                        if (p.elo < minElo) {
                            minElo = p.elo;
                            bottomId = p.id;
                        }
                    });
                    setTopEloPlayerId(topId);
                    setBottomEloPlayerId(bottomId);
                  }
                }
            } catch (error) {
                console.error("Failed to fetch players:", error);
                setAllPlayers([]);
            } finally {
                setIsPlayersLoading(false);
            }
        }
        
        async function fetchRivalries() {
            setIsRivalriesLoading(true);
            try {
                const res = await fetch('/api/stats/head-to-head');
                if (!res.ok) throw new Error('Failed to fetch rivalries');
                const data: Rivalry[] = await res.json();
                setTopRivalries(data);
            } catch (error) {
                console.error("Failed to fetch rivalries:", error);
                setTopRivalries([]);
            } finally {
                setIsRivalriesLoading(false);
            }
        }

        fetchPlayers();
        fetchRivalries();
    }, [dataVersion]);

    const activePlayers = allPlayers.filter(p => p.status === 'active');

    const handleFetchPlayerStats = async () => {
        if (!p1 || !p2) return;
        setIsLoading(true);
        setStats(null);
        try {
            const res = await fetch('/api/stats/head-to-head', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ playerIds: [p1, p2] }),
            });
            if (res.ok) {
                const data = await res.json();
                setStats(data);
            }
        } catch (error) {
            console.error('Failed to fetch H2H player stats:', error);
        } finally {
            setIsLoading(false);
        }
    }

    const handleFetchTeamStats = async () => {
        if (!t1p1 || !t1p2 || !t2p1 || !t2p2) return;
        setIsLoading(true);
        setStats(null);
        try {
            const res = await fetch('/api/stats/head-to-head', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ playerIds: [t1p1, t1p2, t2p1, t2p2] }),
            });
            if (res.ok) {
                const data = await res.json();
                setStats(data);
            }
        } catch (error) {
            console.error('Failed to fetch H2H team stats:', error);
        } finally {
            setIsLoading(false);
        }
    }

    const clearSelections = () => {
        setP1(null);
        setP2(null);
        setT1P1(null);
        setT1P2(null);
        setT2P1(null);
        setT2P2(null);
        setStats(null);
    }
    
    const getPlayer = (id: string | null) => id ? allPlayers.find(p => p.id === id) : null;

    const canSubmitPlayers = p1 && p2 && p1 !== p2;
    const teamPlayers = [t1p1, t1p2, t2p1, t2p2].filter(Boolean);
    const canSubmitTeams = teamPlayers.length === 4 && new Set(teamPlayers).size === 4;

    const renderPlayerStats = (stats: PlayerH2HStats) => {
        const player1 = getPlayer(p1);
        const player2 = getPlayer(p2);
        if (!player1 || !player2) return null;

        const chartData = [
            { name: player1.firstName, wins: stats.summary.player1Wins, fill: "hsl(var(--chart-1))" },
            { name: player2.firstName, wins: stats.summary.player2Wins, fill: "hsl(var(--chart-2))"  },
        ];

        const chartConfig = {
            wins: { label: "Wins" },
            [player1.firstName]: { label: player1.firstName, color: "hsl(var(--chart-1))" },
            [player2.firstName]: { label: player2.firstName, color: "hsl(var(--chart-2))" },
        } satisfies ChartConfig

        const p1GoalDiff = stats.summary.player1GoalsFor - stats.summary.player1GoalsAgainst;
        const netElo = stats.summary.netEloExchange;

        return (
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center justify-center text-xl">
                        <div className="flex flex-col items-center gap-2 min-w-0">
                            <PlayerAvatar player={player1} className="h-14 w-14" />
                            <span className={cn("font-bold truncate", player1.id === topEloPlayerId && "text-primary", player1.id === bottomEloPlayerId && "text-destructive")}>{player1.firstName}</span>
                        </div>
                        <Swords className="w-6 h-6 mx-4 text-primary shrink-0" />
                        <div className="flex flex-col items-center gap-2 min-w-0">
                            <PlayerAvatar player={player2} className="h-14 w-14" />
                            <span className={cn("font-bold truncate", player2.id === topEloPlayerId && "text-primary", player2.id === bottomEloPlayerId && "text-destructive")}>{player2.firstName}</span>
                        </div>
                    </CardTitle>
                     <CardDescription className="text-center">
                        A summary of their history as opponents and teammates.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                    <div>
                        <h3 className="font-semibold mb-3 flex items-center"><Trophy className="mr-2 h-5 w-5"/> As Opponents</h3>
                        <div className="space-y-3 p-4 rounded-lg bg-muted/50">
                            <StatDisplay icon={Swords} label="Matches Played" value={stats.summary.totalMatchesAgainst} />
                            <div className="h-40">
                                <ChartContainer config={chartConfig} className="w-full h-full">
                                    <BarChart data={chartData} accessibilityLayer>
                                        <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={10} />
                                        <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
                                        <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
                                        <Bar dataKey="wins" radius={5} />
                                    </BarChart>
                                </ChartContainer>
                            </div>
                            <Separator/>
                            <h4 className="font-medium pt-2 text-sm">Detailed Breakdown</h4>
                            <TooltipProvider>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <div className="flex items-center text-sm">
                                            <ArrowUpDown className="w-5 h-5 mr-3 text-muted-foreground" />
                                            <span className="flex-1">{`Net ELO (for ${player1.firstName})`}</span>
                                            <span className={cn("font-bold", netElo > 0 ? "text-green-600 dark:text-green-400" : netElo < 0 ? "text-red-600 dark:text-red-400" : "")}>{`${netElo >= 0 ? '+' : ''}${netElo.toFixed(1)}`}</span>
                                            <Info className="w-3 h-3 ml-2 text-muted-foreground" />
                                        </div>
                                    </TooltipTrigger>
                                    <TooltipContent>
                                        <p>Total ELO points gained or lost by this player<br/> in matches against their opponent.</p>
                                    </TooltipContent>
                                </Tooltip>
                            </TooltipProvider>
                            <StatDisplay 
                                icon={Target} 
                                label={`Goal Difference (for ${player1.firstName})`}
                                value={p1GoalDiff > 0 ? `+${p1GoalDiff}`: p1GoalDiff}
                                valueClassName={p1GoalDiff > 0 ? "text-green-600 dark:text-green-400" : p1GoalDiff < 0 ? "text-red-600 dark:text-red-400" : ""}
                            />
                            <StatDisplay icon={Shield} label="Clean Sheets" value={`${stats.summary.player1CleanSheets} - ${stats.summary.player2CleanSheets}`} />
                            <Separator/>
                            <HeadToHeadForm form={stats.recentForm} sideName={player1.firstName} />
                        </div>
                    </div>
                    {stats.matchesAsTeammates.count > 0 && (
                        <div>
                            <h3 className="font-semibold mb-3 flex items-center"><Handshake className="mr-2 h-5 w-5"/> As Teammates</h3>
                            <div className="space-y-3 p-4 rounded-lg bg-muted/50">
                                <StatDisplay icon={Users} label="Matches Played" value={stats.matchesAsTeammates.count} />
                                <StatDisplay icon={TrendingUp} label="Wins Together" value={stats.matchesAsTeammates.wins} />
                                <StatDisplay icon={TrendingDown} label="Losses Together" value={stats.matchesAsTeammates.losses} />
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        )
    };
    
    const renderTeamStats = (stats: TeamH2HStats) => {
        const team1p1 = getPlayer(t1p1);
        const team1p2 = getPlayer(t1p2);
        const team2p1 = getPlayer(t2p1);
        const team2p2 = getPlayer(t2p2);
        if (!team1p1 || !team1p2 || !team2p1 || !team2p2) return null;

        const team1Name = `${team1p1.firstName} & ${team1p2.firstName}`;
        const team2Name = `${team2p1.firstName} & ${team2p2.firstName}`;

         const chartData = [
            { name: "Team 1", wins: stats.summary.team1Wins, fill: "hsl(var(--chart-1))" },
            { name: "Team 2", wins: stats.summary.team2Wins, fill: "hsl(var(--chart-2))" },
        ];

        const chartConfig = {
            wins: { label: "Wins" },
            "Team 1": { label: team1Name, color: "hsl(var(--chart-1))" },
            "Team 2": { label: team2Name, color: "hsl(var(--chart-2))" },
        } satisfies ChartConfig

        return (
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center justify-center text-xl text-center">
                        <div className="flex flex-col items-center gap-2">
                            <TeamAvatar player1={team1p1 as Player} player2={team1p2 as Player} size={64} />
                            <p>
                                <span className={cn("font-bold", team1p1.id === topEloPlayerId && "text-primary", team1p1.id === bottomEloPlayerId && "text-destructive")}>{team1p1.firstName}</span> & <span className={cn("font-bold", team1p2.id === topEloPlayerId && "text-primary", team1p2.id === bottomEloPlayerId && "text-destructive")}>{team1p2.firstName}</span>
                            </p>
                        </div>
                        <Swords className="w-6 h-6 mx-4 text-primary shrink-0" />
                        <div className="flex flex-col items-center gap-2">
                            <TeamAvatar player1={team2p1 as Player} player2={team2p2 as Player} size={64} />
                            <p>
                                <span className={cn("font-bold", team2p1.id === topEloPlayerId && "text-primary", team2p1.id === bottomEloPlayerId && "text-destructive")}>{team2p1.firstName}</span> & <span className={cn("font-bold", team2p2.id === topEloPlayerId && "text-primary", team2p2.id === bottomEloPlayerId && "text-destructive")}>{team2p2.firstName}</span>
                            </p>
                        </div>
                    </CardTitle>
                     <CardDescription className="text-center">
                        A summary of this specific team matchup.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                    <div>
                        <h3 className="font-semibold mb-3 flex items-center"><Trophy className="mr-2 h-5 w-5"/> Head to Head</h3>
                        <div className="space-y-3 p-4 rounded-lg bg-muted/50">
                            <StatDisplay icon={Swords} label="Total Matches" value={stats.summary.totalMatches} />
                            <div className="h-40">
                                <ChartContainer config={chartConfig} className="w-full h-full">
                                    <BarChart data={chartData} layout="vertical" accessibilityLayer>
                                        <YAxis dataKey="name" type="category" tickLine={false} axisLine={false} tickMargin={10} width={80} />
                                        <XAxis type="number" hide />
                                        <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
                                        <Bar dataKey="wins" layout="vertical" radius={5} />
                                    </BarChart>
                                </ChartContainer>
                            </div>
                            <HeadToHeadForm form={stats.recentForm} sideName={team1Name} />
                        </div>
                    </div>
                </CardContent>
            </Card>
        )
    }

    return (
        <div className="container mx-auto p-4 md-p-6 space-y-6">
            <div className="flex justify-between items-center">
                <h1 className="text-2xl font-bold font-headline">Head-to-Head</h1>
                <Button variant="ghost" size="sm" onClick={clearSelections}><RefreshCw className="mr-2" />Clear</Button>
            </div>
            
            <Tabs defaultValue="players" className="w-full">
                <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="players">Player vs Player</TabsTrigger>
                    <TabsTrigger value="teams">Team vs Team</TabsTrigger>
                    <TabsTrigger value="rivalries">Top Rivalries</TabsTrigger>
                </TabsList>
                <TabsContent value="players">
                    <Card>
                        <CardContent className="pt-6 space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <Select onValueChange={setP1} value={p1 || ''} disabled={isPlayersLoading}>
                                    <SelectTrigger><SelectValue placeholder="Select Player 1" /></SelectTrigger>
                                    <SelectContent>
                                        {activePlayers.map(p => <SelectItem key={p.id} value={p.id} disabled={p.id === p2}><PlayerOption player={p} /></SelectItem>)}
                                    </SelectContent>
                                </Select>
                                <Select onValueChange={setP2} value={p2 || ''} disabled={isPlayersLoading}>
                                    <SelectTrigger><SelectValue placeholder="Select Player 2" /></SelectTrigger>
                                    <SelectContent>
                                        {activePlayers.map(p => <SelectItem key={p.id} value={p.id} disabled={p.id === p1}><PlayerOption player={p} /></SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <Button onClick={handleFetchPlayerStats} disabled={!canSubmitPlayers || isLoading} className="w-full">
                                {isLoading ? <Loader2 className="animate-spin" /> : <><Swords className="mr-2"/>Compare Players</>}
                            </Button>
                        </CardContent>
                    </Card>
                </TabsContent>
                <TabsContent value="teams">
                     <Card>
                        <CardContent className="pt-6 space-y-4">
                            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                                <p className="col-span-1 text-sm font-medium">Team 1</p>
                                <p className="col-span-1 text-sm font-medium">Team 2</p>
                                <Select onValueChange={setT1P1} value={t1p1 || ''} disabled={isPlayersLoading}>
                                    <SelectTrigger><SelectValue placeholder="Player 1" /></SelectTrigger>
                                    <SelectContent>
                                        {activePlayers.map(p => <SelectItem key={p.id} value={p.id} disabled={teamPlayers.includes(p.id) && t1p1 !== p.id}><PlayerOption player={p} /></SelectItem>)}
                                    </SelectContent>
                                </Select>
                                <Select onValueChange={setT2P1} value={t2p1 || ''} disabled={isPlayersLoading}>
                                    <SelectTrigger><SelectValue placeholder="Player 1" /></SelectTrigger>
                                    <SelectContent>
                                        {activePlayers.map(p => <SelectItem key={p.id} value={p.id} disabled={teamPlayers.includes(p.id) && t2p1 !== p.id}><PlayerOption player={p} /></SelectItem>)}
                                    </SelectContent>
                                </Select>
                                <Select onValueChange={setT1P2} value={t1p2 || ''} disabled={isPlayersLoading}>
                                    <SelectTrigger><SelectValue placeholder="Player 2" /></SelectTrigger>
                                    <SelectContent>
                                        {activePlayers.map(p => <SelectItem key={p.id} value={p.id} disabled={teamPlayers.includes(p.id) && t1p2 !== p.id}><PlayerOption player={p} /></SelectItem>)}
                                    </SelectContent>
                                </Select>
                                <Select onValueChange={setT2P2} value={t2p2 || ''} disabled={isPlayersLoading}>
                                    <SelectTrigger><SelectValue placeholder="Player 2" /></SelectTrigger>
                                    <SelectContent>
                                        {activePlayers.map(p => <SelectItem key={p.id} value={p.id} disabled={teamPlayers.includes(p.id) && t2p2 !== p.id}><PlayerOption player={p} /></SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <Button onClick={handleFetchTeamStats} disabled={!canSubmitTeams || isLoading} className="w-full">
                                {isLoading ? <Loader2 className="animate-spin" /> : <><Swords className="mr-2"/>Compare Teams</>}
                            </Button>
                        </CardContent>
                    </Card>
                </TabsContent>
                <TabsContent value="rivalries">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center"><Flame className="mr-2 text-orange-600 dark:text-orange-400" /> Top Rivalries</CardTitle>
                            <CardDescription>The most frequent head-to-head matchups in the league.</CardDescription>
                        </CardHeader>
                        <CardContent>
                           {isRivalriesLoading ? (
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                   <Skeleton className="h-48" />
                                   <Skeleton className="h-48" />
                                   <Skeleton className="h-48" />
                                </div>
                            ) : topRivalries.length > 0 ? (
                               <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                   {topRivalries.map((rivalry, index) => <RivalryCard key={index} rivalry={rivalry} />)}
                               </div>
                            ) : (
                                <div className="text-center py-10 text-muted-foreground">
                                    <p>Not enough matches played to determine top rivalries.</p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>


            {isLoading && (
                 <Card>
                    <CardHeader><Skeleton className="h-6 w-3/4" /></CardHeader>
                    <CardContent className="space-y-4">
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                        <Separator />
                        <Skeleton className="h-8 w-full" />
                        <Skeleton className="h-8 w-full" />
                    </CardContent>
                 </Card>
            )}

            {stats && (
                <div className="mt-6">
                    {stats.type === 'players' && renderPlayerStats(stats as PlayerH2HStats)}
                    {stats.type === 'teams' && renderTeamStats(stats as TeamH2HStats)}
                </div>
            )}

            {!isLoading && !stats && (
                <Card className="text-center mt-6">
                    <CardContent className="p-10">
                         <p className="text-muted-foreground">Select players or teams to compare their stats.</p>
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
