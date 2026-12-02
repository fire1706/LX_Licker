

'use client';

import { useMemo, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { Player, Match, Achievement, PlayerAnalysisData, SignatureStats } from '@/types';
import PlayerAvatar from '@/components/PlayerAvatar';
import EditPlayerDialog from '@/components/EditPlayerDialog';
import SharePlayerCardDialog from '@/components/SharePlayerCardDialog';
import { SeasonCrowns } from '@/components/stats/shared';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Line, ResponsiveContainer, XAxis, YAxis, Tooltip, Label, Bar, Area, AreaChart, LineChart } from 'recharts';
import { ChartConfig, ChartContainer, ChartTooltipContent } from '@/components/ui/chart';
import { Crown, Heart, Shield, Swords, Target, ThumbsDown, TrendingUp, Star, ChevronsUp, ChevronsDown, BarChart2, Gamepad2, BrainCircuit, Goal, Flame, TrendingDown as TrendingDownIcon, Skull, Anchor, CheckSquare, Pencil } from 'lucide-react';
import { Tooltip as UITooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getXpForNextLevel } from '@/lib/calculateStats';
import { format } from 'date-fns';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';


const StatCard = ({ icon: Icon, label, value, description, valueClassName }: { icon: React.ComponentType<{className?: string}>, label: string, value: string | number, description?: string, valueClassName?: string }) => (
    <Card className="flex-1 p-4 bg-muted/50 text-center">
        <Icon className="w-6 h-6 mx-auto mb-2 text-primary" />
        <p className={cn("text-2xl font-bold", valueClassName)}>{value}</p>
        <p className="text-sm text-muted-foreground">{label}</p>
        {description && <p className="text-xs text-muted-foreground/80 mt-1">{description}</p>}
    </Card>
);

const AchievementBadge = ({ achievement, achievementDefs }: { achievement: Achievement, achievementDefs: any }) => {
    const achDef = Object.values(achievementDefs).find((def: any) => def.id === achievement.id);
    if (!achDef) return null;
    
    const { name, description, Icon, xp } = achDef as any;

    return (
        <TooltipProvider>
            <UITooltip>
                <TooltipTrigger asChild>
                    <div className="flex flex-col items-center gap-2 p-3 bg-muted/50 rounded-lg text-center w-36 flex-grow transition-transform hover:scale-105">
                        <Icon className="w-10 h-10 text-primary" />
                        <p className="text-sm font-semibold leading-tight">{name}</p>
                    </div>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs text-center">
                    <p className="font-bold">{name}</p>
                    <p className="text-sm">{description}</p>
                    <p className="font-bold text-primary mt-1">+{xp} XP</p>
                </TooltipContent>
            </UITooltip>
        </TooltipProvider>
    )
}

// Add a new type for the combined analysis and signature stats
type FullPlayerAnalysis = PlayerAnalysisData & { signatureStats: SignatureStats };


export default function PlayerProfilePage() {
    const params = useParams();
    const playerId = Array.isArray(params.id) ? params.id[0] : params.id;
    const [playerAnalysis, setPlayerAnalysis] = useState<FullPlayerAnalysis | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [achievementDefs, setAchievementDefs] = useState(null);


    useEffect(() => {
        async function fetchAchievements() {
            const { achievements } = await import('@/lib/achievements');
            setAchievementDefs(achievements as any);
        }
        fetchAchievements();

        if (playerId) {
            setIsLoading(true);
            fetch(`/api/players/${playerId}`)
                .then(res => res.json())
                .then(data => {
                    if (data.error) {
                         console.error(data.error);
                         setPlayerAnalysis(null);
                    } else {
                        setPlayerAnalysis(data);
                    }
                })
                .finally(() => setIsLoading(false));
        }
    }, [playerId]);

    const { topEloPlayerId, bottomEloPlayerId } = useMemo(() => {
        if (!playerAnalysis) return { topEloPlayerId: null, bottomEloPlayerId: null };
        const activePlayers = playerAnalysis.allPlayers.filter(p => p.status === 'active');
        if (activePlayers.length === 0) return { topEloPlayerId: null, bottomEloPlayerId: null };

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
        return { topEloPlayerId: topId, bottomEloPlayerId: bottomId };
    }, [playerAnalysis]);

    if (isLoading || !achievementDefs) {
        return (
            <div className="container mx-auto p-4 md:p-6 space-y-6">
                 <Card>
                    <CardContent className="p-6">
                        <div className="flex items-center gap-6">
                            <Skeleton className="h-28 w-28 rounded-full" />
                            <div className="space-y-3">
                                <Skeleton className="h-9 w-52" />
                                <Skeleton className="h-5 w-32" />
                                 <div className="flex gap-4 pt-2">
                                    <Skeleton className="h-10 w-24" />
                                    <Skeleton className="h-10 w-24" />
                                    <Skeleton className="h-10 w-24" />
                                </div>
                            </div>
                        </div>
                    </CardContent>
                 </Card>
                 <Skeleton className="h-96 w-full" />
            </div>
        )
    }

    if (!playerAnalysis || !playerAnalysis.player) {
        return (
            <div className="container mx-auto p-4 md:p-6">
                <p>Player not found or could not be loaded.</p>
            </div>
        )
    }
    
    const { player: fullPlayerData, matches: playerMatches, dynamicDuo, nemesis, performanceTrend, blueWins, blueLosses, redWins, redLosses, allPlayers, signatureStats } = playerAnalysis;

    const totalGames = fullPlayerData.wins + fullPlayerData.losses;
    const winRatio = totalGames > 0 ? (fullPlayerData.wins / totalGames) * 100 : 0;
    const goalDifference = fullPlayerData.goalsFor - fullPlayerData.goalsAgainst;
    const goalsForPerMatch = totalGames > 0 ? (fullPlayerData.goalsFor / totalGames).toFixed(2) : 0;
    const goalsAgainstPerMatch = totalGames > 0 ? (fullPlayerData.goalsAgainst / totalGames).toFixed(2) : 0;
    
    const getPlayerById = (id: string | null): Player | undefined => id ? allPlayers.find(p => p.id === id) : undefined;
    
    const rankedActive = allPlayers.filter(p => p.status === 'active').sort((a, b) => b.elo - a.elo);
    const rankIndex = rankedActive.findIndex(p => p.id === fullPlayerData.id);

    const isTopPlayer = fullPlayerData.id === topEloPlayerId;
    const isBottomPlayer = fullPlayerData.id === bottomEloPlayerId;

    const winRateChartConfig = {
        winRate: { label: "Win Rate", color: "hsl(var(--primary))" },
    } satisfies ChartConfig;

    const eloChartConfig = {
        elo: { label: "ELO", color: "hsl(var(--chart-2))" },
    } satisfies ChartConfig;
    
    const xpForCurrentLevel = getXpForNextLevel(fullPlayerData.level);
    const xpForNextLevel = getXpForNextLevel(fullPlayerData.level + 1);
    const xpProgress = xpForNextLevel > xpForCurrentLevel ? ((fullPlayerData.xp - xpForCurrentLevel) / (xpForNextLevel - xpForCurrentLevel)) * 100 : 0;
    
    const TeamColorStats = ({wins, losses, teamName, colorClass}: {wins: number, losses: number, teamName: string, colorClass: string}) => {
        const total = wins + losses;
        const rate = total > 0 ? (wins/total * 100).toFixed(0) : 0;
        return (
            <div className="text-center">
                <p className={cn("font-bold", colorClass)}>{teamName}</p>
                <p className="font-semibold text-lg">{wins}W - {losses}L</p>
                <p className="text-sm text-muted-foreground">{rate}% Win Rate</p>
            </div>
        )
    }

    const blueGames = blueWins + blueLosses;
    const redGames = redWins + redLosses;
    const totalTeamGames = blueGames + redGames;
    const bluePercentage = totalTeamGames > 0 ? (blueGames / totalTeamGames) * 100 : 50;

    const gradientStyle = {
      backgroundImage: `linear-gradient(to right, rgba(59, 130, 246, 0.2) ${bluePercentage - 20}%, rgba(239, 68, 68, 0.2) ${bluePercentage + 20}%)`
    };


    return (
        <div className="container mx-auto p-4 md:p-6">
            <header className="mb-6">
                 <Card className="overflow-hidden">
                    <div style={gradientStyle} className="p-6">
                        <div className="flex flex-col sm:flex-row items-center gap-6">
                            <PlayerAvatar player={fullPlayerData} className="h-28 w-28" />
                            <div className="text-center sm:text-left">
                                <div className="flex items-center justify-center sm:justify-start gap-2">
                                     <h1 className={cn("text-3xl font-bold font-headline", isTopPlayer && "text-primary", isBottomPlayer && "text-destructive")}>
                                        {fullPlayerData.nickname || fullPlayerData.firstName} {fullPlayerData.lastName}
                                     </h1>
                                     {fullPlayerData.nickname && (
                                        <span className="text-sm text-muted-foreground">({fullPlayerData.firstName})</span>
                                     )}
                                </div>
                                <p className="text-muted-foreground mt-1">Player Dossier</p>
                                <SeasonCrowns titles={fullPlayerData.seasonTitles} showLabel className="mt-2 justify-center sm:justify-start" />
                                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 mt-3 text-sm">
                                    <div className="flex items-center gap-1">
                                        <Star className="w-4 h-4 text-primary" />
                                        <strong>{fullPlayerData.elo.toFixed(0)}</strong> ELO
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <BarChart2 className="w-4 h-4 text-muted-foreground" />
                                        <strong>{fullPlayerData.wins}</strong>W / <strong>{fullPlayerData.losses}</strong>L
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <Shield className="w-4 h-4 text-muted-foreground" />
                                        Level <strong>{fullPlayerData.level}</strong>
                                    </div>
                                </div>
                            </div>
                            <div className="mt-4 sm:mt-0 sm:ml-auto flex flex-wrap justify-center gap-2">
                                <SharePlayerCardDialog
                                    player={fullPlayerData}
                                    achievementDefs={achievementDefs}
                                    rank={rankIndex >= 0 ? rankIndex + 1 : null}
                                    totalPlayers={rankedActive.length}
                                />
                                <EditPlayerDialog
                                    player={fullPlayerData}
                                    onSaved={async () => {
                                        const res = await fetch(`/api/players/${playerId}`);
                                        const data = await res.json();
                                        if (!data.error) setPlayerAnalysis(data);
                                    }}
                                />
                            </div>
                        </div>
                    </div>
                </Card>
            </header>

            <Tabs defaultValue="overview">
                <TabsList className="grid w-full grid-cols-2 md:grid-cols-4">
                    <TabsTrigger value="overview">Overview</TabsTrigger>
                    <TabsTrigger value="deep-dive">Deep Dive</TabsTrigger>
                    <TabsTrigger value="achievements">Achievements</TabsTrigger>
                    <TabsTrigger value="match-history">Match History</TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="mt-6">
                     <section className="space-y-6">
                         <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                             <Card className="md:col-span-1">
                                <CardHeader><CardTitle>Level Progress</CardTitle></CardHeader>
                                <CardContent>
                                    <div className="space-y-2">
                                        <Progress value={xpProgress} />
                                        <div className="flex justify-between text-xs text-muted-foreground">
                                            <span>{fullPlayerData.xp.toLocaleString()} XP</span>
                                            <span>Next: {xpForNextLevel.toLocaleString()} XP</span>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                             <Card className="md:col-span-2">
                                <CardHeader><CardTitle>ELO Rating</CardTitle></CardHeader>
                                <CardContent className="flex justify-around items-center">
                                     <p className="text-4xl font-bold">{fullPlayerData.elo.toFixed(1)}</p>
                                     <div className="flex flex-col gap-2 text-sm text-muted-foreground">
                                        <div className="flex items-center gap-2"><ChevronsUp className="h-5 w-5 text-green-600 dark:text-green-400" />High: <strong>{fullPlayerData.highestElo.toFixed(1)}</strong></div>
                                        <div className="flex items-center gap-2"><ChevronsDown className="h-5 w-5 text-red-600 dark:text-red-400" />Low: <strong>{fullPlayerData.lowestElo.toFixed(1)}</strong></div>
                                     </div>
                                </CardContent>
                            </Card>
                        </div>
                        <Card>
                            <CardHeader><CardTitle>Career Statistics</CardTitle></CardHeader>
                            <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                <StatCard icon={TrendingUp} label="Win Ratio" value={`${winRatio.toFixed(1)}%`} />
                                <StatCard icon={Flame} label="Longest Win Streak" value={fullPlayerData.longestWinStreak} valueClassName="text-green-600 dark:text-green-400" />
                                <StatCard icon={TrendingDownIcon} label="Longest Loss Streak" value={fullPlayerData.longestLossStreak} valueClassName="text-red-600 dark:text-red-400" />
                                <StatCard icon={Swords} label="Goal Diff." value={goalDifference > 0 ? `+${goalDifference}` : goalDifference} valueClassName={goalDifference > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'} />
                                <StatCard icon={Goal} label="Goals For" value={fullPlayerData.goalsFor} />
                                <StatCard icon={Shield} label="Goals Against" value={fullPlayerData.goalsAgainst} />
                                <StatCard icon={Target} label="Goals / Game" value={goalsForPerMatch} />
                                <StatCard icon={Shield} label="Goals Against / Game" value={goalsAgainstPerMatch} />
                            </CardContent>
                        </Card>
                         <Card>
                            <CardHeader>
                                <CardTitle>Signature Stats</CardTitle>
                                <CardDescription>What defines this player's style?</CardDescription>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className={cn("p-4 rounded-lg flex items-center gap-4", signatureStats.isFortress ? "bg-blue-500/10 border-blue-500/50 border" : "bg-muted/50")}>
                                    <Anchor className={cn("w-8 h-8", signatureStats.isFortress ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground")} />
                                    <div>
                                        <p className="font-bold">The Fortress</p>
                                        <p className="text-sm text-muted-foreground">This player has the best "Goals Against Per Match" average in the league.</p>
                                    </div>
                                    {signatureStats.isFortress && <CheckSquare className="w-6 h-6 text-blue-600 dark:text-blue-400 ml-auto" />}
                                </div>
                                 <div className={cn("p-4 rounded-lg flex items-center gap-4", signatureStats.isFinisher ? "bg-purple-500/10 border-purple-500/50 border" : "bg-muted/50")}>
                                    <Swords className={cn("w-8 h-8", signatureStats.isFinisher ? "text-purple-600 dark:text-purple-400" : "text-muted-foreground")} />
                                    <div>
                                        <p className="font-bold">The Finisher</p>
                                        <p className="text-sm text-muted-foreground">This player has the most wins in "clutch" games (decided by 2 points).</p>
                                    </div>
                                    {signatureStats.isFinisher && <CheckSquare className="w-6 h-6 text-purple-600 dark:text-purple-400 ml-auto" />}
                                </div>
                            </CardContent>
                        </Card>
                    </section>
                </TabsContent>

                <TabsContent value="deep-dive" className="mt-6">
                     <section className="space-y-6">
                        <Card>
                            <CardHeader><CardTitle>Player Relationships</CardTitle></CardHeader>
                            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                {dynamicDuo && dynamicDuo.player ? (
                                    <Card>
                                        <CardHeader className="text-center pb-2">
                                            <Heart className="mx-auto text-pink-600 dark:text-pink-400 h-8 w-8" />
                                            <CardTitle className="text-lg mt-2">Dynamic Duo</CardTitle>
                                        </CardHeader>
                                        <CardContent className="text-center">
                                            <PlayerAvatar player={dynamicDuo.player} className="h-16 w-16 mx-auto mb-2" />
                                            <p className={cn("font-semibold", dynamicDuo.player.id === topEloPlayerId && "text-primary", dynamicDuo.player.id === bottomEloPlayerId && "text-destructive")}>{dynamicDuo.player.firstName}</p>
                                            <p className="text-sm text-green-600 dark:text-green-400 font-bold">{dynamicDuo.wins} wins together</p>
                                        </CardContent>
                                    </Card>
                                ) : <p className="text-muted-foreground text-center col-span-1">Not enough data to determine duo.</p>}
                                {nemesis && nemesis.player ? (
                                    <Card>
                                        <CardHeader className="text-center pb-2">
                                            <Swords className="mx-auto text-red-600 dark:text-red-400 h-8 w-8"/>
                                            <CardTitle className="text-lg mt-2">Nemesis</CardTitle>
                                        </CardHeader>
                                        <CardContent className="text-center">
                                            <PlayerAvatar player={nemesis.player} className="h-16 w-16 mx-auto mb-2" />
                                            <p className={cn("font-semibold", nemesis.player.id === topEloPlayerId && "text-primary", nemesis.player.id === bottomEloPlayerId && "text-destructive")}>{nemesis.player.firstName}</p>
                                            <p className="text-sm text-red-600 dark:text-red-400 font-bold">{nemesis.losses} losses against</p>
                                        </CardContent>
                                    </Card>
                                ) : <p className="text-muted-foreground text-center col-span-1">Not enough data to determine nemesis.</p>}
                            </CardContent>
                        </Card>
                        
                        <Card>
                            <CardHeader><CardTitle>Team Performance</CardTitle></CardHeader>
                            <CardContent className="flex justify-around items-center">
                                 <TeamColorStats wins={blueWins ?? 0} losses={blueLosses ?? 0} teamName="Blue Team" colorClass="text-blue-600 dark:text-blue-400" />
                                 <div className="h-16 w-px bg-border" />
                                 <TeamColorStats wins={redWins ?? 0} losses={redLosses ?? 0} teamName="Red Team" colorClass="text-red-600 dark:text-red-400" />
                            </CardContent>
                        </Card>

                        {performanceTrend && performanceTrend.length > 1 && (
                            <div className="grid grid-cols-1 md:grid-cols-1 lg:grid-cols-2 gap-6">
                                <Card>
                                    <CardHeader>
                                        <CardTitle>Recent Win Rate</CardTitle>
                                        <CardDescription>Over the last 20 games.</CardDescription>
                                    </CardHeader>
                                    <CardContent>
                                        <div className="h-60">
                                            <ChartContainer config={winRateChartConfig} className="w-full h-full">
                                                <AreaChart accessibilityLayer data={performanceTrend} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                                                    <XAxis dataKey="match" hide />
                                                    <YAxis domain={[0, 100]} stroke="hsl(var(--muted-foreground))" fontSize={12} tickFormatter={(value) => `${value}%`} />
                                                    <Tooltip cursor={false} content={<ChartTooltipContent formatter={(value) => `${Number(value).toFixed(0)}%`} />} />
                                                    <Area dataKey="winRate" type="monotone" fill="hsl(var(--primary))" stroke="hsl(var(--primary))" dot={false} />
                                                </AreaChart>
                                            </ChartContainer>
                                        </div>
                                    </CardContent>
                                </Card>
                                <Card>
                                    <CardHeader>
                                        <CardTitle>Recent ELO</CardTitle>
                                        <CardDescription>Over the last 20 games.</CardDescription>
                                    </CardHeader>
                                    <CardContent>
                                        <div className="h-60">
                                            <ChartContainer config={eloChartConfig} className="w-full h-full">
                                                <LineChart accessibilityLayer data={performanceTrend} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                                                    <XAxis dataKey="match" hide />
                                                    <YAxis domain={['dataMin - 20', 'dataMax + 20']} stroke="hsl(var(--muted-foreground))" fontSize={12} tickFormatter={(value) => Math.round(value as number).toString()} />
                                                    <Tooltip cursor={false} content={<ChartTooltipContent formatter={(value) => Number(value).toFixed(1)} />} />
                                                    <Line dataKey="elo" type="monotone" stroke="hsl(var(--chart-2))" strokeWidth={2} dot={false} />
                                                </LineChart>
                                            </ChartContainer>
                                        </div>
                                    </CardContent>
                                </Card>
                            </div>
                        )}
                    </section>
                </TabsContent>
                
                <TabsContent value="achievements" className="mt-6">
                    {fullPlayerData.achievements.length > 0 ? (
                        <Card>
                            <CardHeader>
                                <CardTitle>Achievements ({fullPlayerData.achievements.length})</CardTitle>
                            </CardHeader>
                            <CardContent className="flex flex-wrap gap-4 justify-center">
                               {fullPlayerData.achievements.map(ach => (
                                   <AchievementBadge key={ach.id} achievement={ach} achievementDefs={achievementDefs} />
                               ))}
                            </CardContent>
                        </Card>
                    ) : (
                        <Card className="text-center p-12">
                             <p className="text-muted-foreground">No achievements earned yet. Keep playing!</p>
                        </Card>
                    )}
                </TabsContent>
                
                <TabsContent value="match-history" className="mt-6">
                     <Card>
                        <CardHeader>
                            <CardTitle>Recent Match History</CardTitle>
                            <CardDescription>
                                Last 10 matches for {fullPlayerData.firstName}.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {playerMatches && playerMatches.length > 0 ? (
                            <div className="space-y-4">
                                {[...playerMatches].slice(-10).reverse().map(match => {
                                    const isTeam1 = match.team1.includes(fullPlayerData.id);
                                    const myTeam = isTeam1 ? match.team1 : match.team2;
                                    const opponentTeam = isTeam1 ? match.team2 : match.team1;
                                    const myTeamScore = isTeam1 ? match.team1Score : match.team2Score;
                                    const opponentTeamScore = isTeam1 ? match.team2Score : match.team1Score;
                                    const won = myTeamScore > opponentTeamScore;

                                    const teammateId = myTeam.find(id => id !== fullPlayerData.id);
                                    const teammate = teammateId ? getPlayerById(teammateId) : null;
                                    const opponent1 = getPlayerById(opponentTeam[0]);
                                    const opponent2 = getPlayerById(opponentTeam[1]);

                                    return (
                                    <div key={match.id} className={`p-4 rounded-lg border-2 ${won ? 'border-green-500/30' : 'border-red-500/30'} bg-muted/30`}>
                                         <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-4 text-sm w-2/5">
                                                {teammate && (
                                                    <div className="flex items-center gap-2">
                                                        <PlayerAvatar player={teammate} className="h-8 w-8" />
                                                        <span>with <span className={cn("font-semibold", teammate.id === topEloPlayerId && "text-primary", teammate.id === bottomEloPlayerId && "text-destructive")}>{teammate.firstName}</span></span>
                                                    </div>
                                                )}
                                            </div>
                                            <div className="text-center">
                                                <p className={`text-xl font-bold ${won ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>{myTeamScore} - {opponentTeamScore}</p>
                                                <p className="text-xs text-muted-foreground">{format(new Date(match.date), 'PP')}</p>
                                            </div>
                                             <div className="flex items-center gap-4 text-sm w-2/5 justify-end">
                                                {opponent1 && opponent2 && (
                                                     <div className="flex items-center gap-2">
                                                        <span>vs <span className={cn("font-semibold", opponent1.id === topEloPlayerId && "text-primary", opponent1.id === bottomEloPlayerId && "text-destructive")}>{opponent1.firstName}</span> & <span className={cn("font-semibold", opponent2.id === topEloPlayerId && "text-primary", opponent2.id === bottomEloPlayerId && "text-destructive")}>{opponent2.firstName}</span></span>
                                                         <div className="flex -space-x-3">
                                                             <PlayerAvatar player={opponent1} className="h-8 w-8" />
                                                              <PlayerAvatar player={opponent2} className="h-8 w-8" />
                                                         </div>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    )
                                })}
                            </div>
                            ) : (
                                <p className="text-muted-foreground text-center">No matches played yet.</p>
                            )}
                        </CardContent>
                     </Card>
                </TabsContent>
            </Tabs>
        </div>
    );
}
