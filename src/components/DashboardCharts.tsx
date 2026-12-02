
'use client';

import { PlayerWithOptionalStats } from '@/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { ChartConfig, ChartContainer, ChartTooltipContent } from '@/components/ui/chart';
import { Skeleton } from './ui/skeleton';
import { useMemo } from 'react';
import { Trophy, TrendingUp, BarChart2, AreaChart, Target, Percent, PieChart as PieIcon, Gamepad2 } from 'lucide-react';

const COLORS = ["hsl(var(--chart-1))", "hsl(var(--chart-2))", "hsl(var(--chart-3))", "hsl(var(--chart-4))", "hsl(var(--chart-5))"];

const WinPercentageChart = ({ players }: { players: PlayerWithOptionalStats[] }) => {
    const topPlayers = useMemo(() => {
        return [...players]
            .filter(p => (p.wins ?? 0) + (p.losses ?? 0) > 0)
            .sort((a, b) => {
                const aRatio = (a.wins ?? 0) / ((a.wins ?? 0) + (a.losses ?? 0));
                const bRatio = (b.wins ?? 0) / ((b.wins ?? 0) + (b.losses ?? 0));
                return bRatio - aRatio;
            })
            .slice(0, 10)
            .reverse(); // For horizontal bar chart
    }, [players]);

    const chartData = topPlayers.map(p => ({
        name: p.acronym,
        winRate: (((p.wins ?? 0) / ((p.wins ?? 0) + (p.losses ?? 0))) * 100).toFixed(1),
        fill: "hsl(var(--chart-2))"
    }));

    const chartConfig = {
        winRate: {
            label: "Win Rate %",
            color: "hsl(var(--chart-2))",
        },
    } satisfies ChartConfig;

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><Percent /> Win Percentage</CardTitle>
                <CardDescription>Top 10 players by win rate.</CardDescription>
            </CardHeader>
            <CardContent>
                <ChartContainer config={chartConfig} className="w-full h-64">
                    <BarChart data={chartData} layout="vertical" margin={{ left: -10 }}>
                        <XAxis type="number" hide domain={[0, 100]} />
                        <YAxis dataKey="name" type="category" tickLine={false} axisLine={false} stroke="hsl(var(--muted-foreground))" fontSize={12} />
                        <Tooltip cursor={{ fill: 'hsl(var(--muted))' }} content={<ChartTooltipContent formatter={(value) => `${value}%`} />} />
                        <Bar dataKey="winRate" radius={4} />
                    </BarChart>
                </ChartContainer>
            </CardContent>
        </Card>
    );
};


const GoalsPerMatchChart = ({ players }: { players: PlayerWithOptionalStats[] }) => {
    const topPlayers = useMemo(() => {
        return [...players]
            .filter(p => (p.wins ?? 0) + (p.losses ?? 0) > 0)
            .sort((a, b) => {
                const aGfRatio = (a.goalsFor ?? 0) / ((a.wins ?? 0) + (a.losses ?? 0));
                const bGfRatio = (b.goalsFor ?? 0) / ((b.wins ?? 0) + (b.losses ?? 0));
                return bGfRatio - aGfRatio;
            })
            .slice(0, 10);
    }, [players]);

    const chartData = topPlayers.map(p => {
        const totalGames = (p.wins ?? 0) + (p.losses ?? 0);
        return {
            name: p.acronym,
            gfPerMatch: totalGames > 0 ? ((p.goalsFor ?? 0) / totalGames) : 0,
            gaPerMatch: totalGames > 0 ? ((p.goalsAgainst ?? 0) / totalGames) : 0,
        };
    });

    const chartConfig = {
        gfPerMatch: {
            label: "Goals For / Match",
            color: "hsl(var(--chart-3))",
        },
        gaPerMatch: {
            label: "Goals Against / Match",
            color: "hsl(var(--chart-5))",
        },
    } satisfies ChartConfig;
    
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><Target /> Goals Per Match</CardTitle>
                <CardDescription>Top 10 players by goals scored per match.</CardDescription>
            </CardHeader>
            <CardContent>
                <ChartContainer config={chartConfig} className="w-full h-64">
                    <BarChart data={chartData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                         <XAxis dataKey="name" tickLine={false} axisLine={false} stroke="hsl(var(--muted-foreground))" fontSize={12} />
                         <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} allowDecimals={false}/>
                        <Tooltip cursor={{ fill: 'hsl(var(--muted))' }} content={<ChartTooltipContent formatter={(v) => typeof v === 'number' ? v.toFixed(2) : v} />} />
                        <Bar dataKey="gfPerMatch" fill="hsl(var(--chart-3))" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="gaPerMatch" fill="hsl(var(--chart-5))" radius={[4, 4, 0, 0]} />
                    </BarChart>
                </ChartContainer>
            </CardContent>
        </Card>
    );
};

const TotalGoalsPieChart = ({ players }: { players: PlayerWithOptionalStats[] }) => {
    const chartData = useMemo(() => {
        const totalGoals = players.reduce((acc, p) => acc + (p.goalsFor ?? 0), 0);
        if (totalGoals === 0) return [];
        return players
            .filter(p => (p.goalsFor ?? 0) > 0)
            .map(p => ({
                name: p.acronym,
                value: p.goalsFor ?? 0,
            }));
    }, [players]);

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><PieIcon /> Goal Contribution</CardTitle>
                <CardDescription>Percentage of total goals scored.</CardDescription>
            </CardHeader>
            <CardContent>
                <ChartContainer config={{}} className="w-full h-64">
                    <PieChart>
                        <Tooltip content={<ChartTooltipContent hideLabel />} />
                        <Pie data={chartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} labelLine={false} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                            {chartData.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                            ))}
                        </Pie>
                        <Legend />
                    </PieChart>
                </ChartContainer>
            </CardContent>
        </Card>
    )
}

const TotalMatchesPieChart = ({ players }: { players: PlayerWithOptionalStats[] }) => {
    const chartData = useMemo(() => {
        const totalMatches = players.reduce((acc, p) => acc + (p.wins ?? 0) + (p.losses ?? 0), 0);
        if (totalMatches === 0) return [];
        return players
            .filter(p => ((p.wins ?? 0) + (p.losses ?? 0)) > 0)
            .map(p => ({
                name: p.acronym,
                value: (p.wins ?? 0) + (p.losses ?? 0),
            }));
    }, [players]);

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><Gamepad2 /> Match Share</CardTitle>
                <CardDescription>Percentage of total matches played.</CardDescription>
            </CardHeader>
            <CardContent>
                <ChartContainer config={{}} className="w-full h-64">
                    <PieChart>
                        <Tooltip content={<ChartTooltipContent hideLabel />} />
                        <Pie data={chartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} labelLine={false} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                            {chartData.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                            ))}
                        </Pie>
                        <Legend />
                    </PieChart>
                </ChartContainer>
            </CardContent>
        </Card>
    )
}

const EloMoversChart = ({ players }: { players: PlayerWithOptionalStats[] }) => {
    const movers = useMemo(() => {
        const sorted = [...players].filter(p => p.eloChange !== 0 && p.eloChange !== undefined).sort((a, b) => Math.abs(b.eloChange ?? 0) - Math.abs(a.eloChange ?? 0));
        return sorted.slice(0, 10).sort((a, b) => (b.eloChange ?? 0) - (a.eloChange ?? 0));
    }, [players]);

    if (movers.length === 0) {
        return (
            <Card>
                 <CardHeader>
                    <CardTitle className="flex items-center gap-2"><AreaChart /> ELO Movers</CardTitle>
                    <CardDescription>Players with the biggest ELO change.</CardDescription>
                </CardHeader>
                <CardContent className="h-64 flex items-center justify-center">
                    <p className="text-muted-foreground">No ELO changes in this period.</p>
                </CardContent>
            </Card>
        )
    }

    const chartData = movers.map(p => ({
        name: p.acronym,
        change: p.eloChange ?? 0,
        fill: (p.eloChange ?? 0) > 0 ? "hsl(var(--chart-2))" : "hsl(var(--chart-5))",
    }));

     const chartConfig = {
        change: {
            label: "ELO Change",
        },
    } satisfies ChartConfig;


    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><AreaChart /> ELO Movers</CardTitle>
                <CardDescription>Players with the biggest ELO change.</CardDescription>
            </CardHeader>
            <CardContent>
                <ChartContainer config={chartConfig} className="w-full h-64">
                    <BarChart data={chartData} layout="vertical" margin={{ left: -10 }}>
                        <XAxis type="number" dataKey="change" domain={['dataMin - 1', 'dataMax + 1']} hide />
                        <YAxis dataKey="name" type="category" tickLine={false} axisLine={false} stroke="hsl(var(--muted-foreground))" fontSize={12} />
                        <Tooltip cursor={{ fill: 'hsl(var(--muted))' }} content={<ChartTooltipContent formatter={(value) => typeof value === 'number' ? value.toFixed(1) : value} />} />
                        <Bar dataKey="change" radius={4} />
                    </BarChart>
                </ChartContainer>
            </CardContent>
        </Card>
    );
};


export default function DashboardCharts({ players, isLoading, filter }: { players: PlayerWithOptionalStats[], isLoading: boolean, filter: string }) {

    if (isLoading) {
        return (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
                <Skeleton className="h-96" />
                <Skeleton className="h-96" />
            </div>
        )
    }

    if (players.length === 0) {
        return null; // Don't show charts if there's no data
    }
    
    const activePlayers = players.filter(p => p.status === 'active');


    return (
        <div className="mb-6">
            <Card>
                <CardHeader>
                    <CardTitle>Leaderboard Snapshot</CardTitle>
                    <CardDescription>A visual overview of the current player standings.</CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-1 lg:grid-cols-2 gap-4 max-md:px-3">
                     {filter === 'all' ? (
                        <>
                            <WinPercentageChart players={activePlayers} />
                            <GoalsPerMatchChart players={activePlayers} />
                            <TotalGoalsPieChart players={activePlayers} />
                            <TotalMatchesPieChart players={activePlayers} />
                        </>
                    ) : (
                        <>
                           <EloMoversChart players={players} />
                           <WinPercentageChart players={players} />
                           <GoalsPerMatchChart players={players} />
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
