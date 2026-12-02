
'use client';

import { useData } from '@/context/DataContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { format } from 'date-fns';
import { Trophy, MoreVertical, Edit, Trash2, ArrowDown, ArrowUp, Loader2 } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Skeleton } from '@/components/ui/skeleton';
import { useMemo, useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Match, Player } from '@/types';
import { cn } from '@/lib/utils';
import TeamAvatar from '@/components/TeamAvatar';
import { calculateStatsAndAchievements } from '@/lib/calculateStats';
import ExportMenu from '@/components/ExportMenu';


const StatCard = ({ title, value, colorClass }: { title: string, value: string, colorClass: string }) => (
  <div className="flex flex-col items-center p-4 bg-muted/50 rounded-lg">
    <p className={`text-3xl font-bold ${colorClass}`}>{value}</p>
    <p className="text-sm text-muted-foreground">{title}</p>
  </div>
);

const MatchActions = ({ match, onDelete }: { match: Match, onDelete: (matchId: string) => void }) => {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [authCode, setAuthCode] = useState('');
  const [authError, setAuthError] = useState('');

  const handleDeleteConfirm = () => {
    if (authCode !== 'Alto') {
      setAuthError('Incorrect code. Please try again.');
      return;
    }
    onDelete(match.id);
    setIsConfirmOpen(false);
    setAuthCode('');
    setAuthError('');
  }

  const resetDialog = () => {
    setAuthCode('');
    setAuthError('');
  }

  return (
    <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8">
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <Link href={`/edit-match/${match.id}`} passHref>
            <DropdownMenuItem>
              <Edit className="mr-2 h-4 w-4" />
              <span>Edit</span>
            </DropdownMenuItem>
          </Link>
          <DropdownMenuItem
            className="text-destructive"
            onSelect={() => setIsConfirmOpen(true)}
          >
            <Trash2 className="mr-2 h-4 w-4" />
            <span>Delete</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Are you sure?</AlertDialogTitle>
          <AlertDialogDescription>
            This action cannot be undone. Please enter the authorization code to permanently delete the match.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-2">
            <Input 
              id="authCode"
              type="password"
              placeholder="Authorization Code"
              value={authCode}
              onChange={(e) => setAuthCode(e.target.value)}
            />
            {authError && <p className="text-sm text-destructive">{authError}</p>}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={resetDialog}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={handleDeleteConfirm} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}


export default function HistoryPage() {
  const { deleteMatch, refreshData, dataVersion } = useData();
  const [matches, setMatches] = useState<Match[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [visibleCount, setVisibleCount] = useState(10);

  useEffect(() => {
    async function fetchData() {
      setIsLoading(true);
      try {
        const [playersRes, matchesRes] = await Promise.all([
          fetch('/api/players'),
          fetch('/api/matches'),
        ]);

        if (!playersRes.ok || !matchesRes.ok) {
          throw new Error('Failed to fetch initial data');
        }

        const rawPlayers: Omit<Player, 'achievements'|'elo'|'etc'>[] = await playersRes.json();
        const rawMatches: Match[] = await matchesRes.json();

        // Recalculate stats to get ELO changes for history view
        const { playersWithStats, matchesWithElo } = calculateStatsAndAchievements(rawPlayers, rawMatches);
        
        setPlayers(playersWithStats);
        setMatches(matchesWithElo.reverse()); // Show most recent matches first
        
      } catch (error) {
        console.error('Failed to fetch data:', error);
      } finally {
        setIsLoading(false);
      }
    }
    fetchData();
  }, [dataVersion]);
  
  const getPlayerById = (id: string) => players.find(p => p.id === id);

  const { topEloPlayerId, bottomEloPlayerId } = useMemo(() => {
    if (players.length === 0) return { topEloPlayerId: null, bottomEloPlayerId: null };
    const activePlayers = players.filter(p => (p.status ?? 'active') === 'active');
    if (activePlayers.length === 0) return { topEloPlayerId: null, bottomEloPlayerId: null };
    
    let topId = null;
    let bottomId = null;
    let maxElo = -Infinity;
    let minElo = Infinity;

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
  }, [players]);


  const teamStats = useMemo(() => {
    if (matches.length === 0) {
      return { redWins: 0, blueWins: 0, totalMatches: 0 };
    }

    let redWins = 0;
    // Team 1 is Blue, Team 2 is Red in this context.
    matches.forEach(match => {
      if (match.team2Score > match.team1Score) {
        redWins++;
      }
    });

    const totalMatches = matches.length;
    const blueWins = totalMatches - redWins;

    return { redWins, blueWins, totalMatches };
  }, [matches]);

  const redWinRate = teamStats.totalMatches > 0 ? ((teamStats.redWins / teamStats.totalMatches) * 100).toFixed(0) : '0';
  const blueWinRate = teamStats.totalMatches > 0 ? ((teamStats.blueWins / teamStats.totalMatches) * 100).toFixed(0) : '0';

  const handleDelete = async (matchId: string) => {
    await deleteMatch(matchId);
    refreshData(); // This will trigger the useEffect to refetch
  }
  
  const displayedMatches = matches.slice(0, visibleCount);

  return (
    <div className="container mx-auto p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
        <h1 className="text-2xl font-bold font-headline">Match History</h1>
        <ExportMenu />
      </div>
      
      {isLoading ? (
        <Card className="mb-6">
          <CardHeader><Skeleton className="h-6 w-48" /></CardHeader>
          <CardContent><Skeleton className="h-24 w-full" /></CardContent>
        </Card>
      ) : matches.length > 0 && (
         <Card className="mb-6">
          <CardHeader>
            <CardTitle>Overall Team Performance</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4">
              <StatCard title="Blue Team Win Rate" value={`${blueWinRate}%`} colorClass="text-blue-600 dark:text-blue-400" />
              <StatCard title="Red Team Win Rate" value={`${redWinRate}%`} colorClass="text-red-600 dark:text-red-400" />
          </CardContent>
        </Card>
      )}

      {isLoading ? (
         <div className="space-y-4">
            {Array.from({ length: 2 }).map((_, i) => (
                <Card key={i}>
                    <CardHeader className="flex flex-row items-start justify-between">
                        <Skeleton className="h-5 w-32" />
                        <Skeleton className="h-8 w-8" />
                    </CardHeader>
                    <CardContent className="flex items-center justify-between">
                        <div className="flex flex-col items-center gap-2 w-1/3">
                            <Skeleton className="h-10 w-16" />
                            <Skeleton className="h-4 w-24" />
                        </div>
                        <div className="text-center">
                            <Skeleton className="h-7 w-16" />
                            <Skeleton className="h-4 w-20 mt-1" />
                        </div>
                        <div className="flex flex-col items-center gap-2 w-1/3">
                            <Skeleton className="h-10 w-16" />
                            <Skeleton className="h-4 w-24" />
                        </div>
                    </CardContent>
                </Card>
            ))}
         </div>
      ) : displayedMatches.length === 0 ? (
        <p className="text-muted-foreground text-center mt-8">No matches played yet.</p>
      ) : (
        <div className="space-y-4">
          {displayedMatches.map((match) => {
            const team1p1 = getPlayerById(match.team1[0]);
            const team1p2 = getPlayerById(match.team1[1]);
            const team2p1 = getPlayerById(match.team2[0]);
            const team2p2 = getPlayerById(match.team2[1]);

            if (!team1p1 || !team1p2 || !team2p1 || !team2p2) return null;

            const team1Won = match.team1Score > match.team2Score;
            const team2Won = match.team2Score > match.team1Score;

            const team1EloChange = match.eloChange?.team1 ?? 0;
            const team2EloChange = match.eloChange?.team2 ?? 0;
            const eloMultiplier = match.eloMultiplier ?? 1;

            const team1BaseEloChange = team1EloChange / eloMultiplier;
            const team2BaseEloChange = team2EloChange / eloMultiplier;


            return (
              <Card key={match.id} className={cn("transition-shadow hover:shadow-md", team1Won && "border-blue-500/50 border-2", team2Won && "border-red-500/50 border-2")}>
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <CardTitle className="text-sm font-normal text-muted-foreground">
                    {format(new Date(match.date), 'PPP p')}
                  </CardTitle>
                  <MatchActions match={match} onDelete={handleDelete} />
                </CardHeader>
                <CardContent className="pt-0">
                    <div className="flex items-center justify-between">
                      {/* Team 1 (Blue) */}
                      <div className="flex flex-col items-center gap-2 w-1/3">
                        <TeamAvatar player1={team1p1} player2={team1p2} />
                        <div className="text-center text-sm">
                          <p className="font-semibold text-blue-600 dark:text-blue-400">Blue Team</p>
                          <p>
                            <Link href={`/players/${team1p1.id}`} className={cn("hover:underline inline-block py-2.5 -my-2.5", team1p1.id === topEloPlayerId && "text-primary font-bold", team1p1.id === bottomEloPlayerId && "text-destructive font-bold")}>{team1p1.firstName}</Link> & <Link href={`/players/${team1p2.id}`} className={cn("hover:underline inline-block py-2.5 -my-2.5", team1p2.id === topEloPlayerId && "text-primary font-bold", team1p2.id === bottomEloPlayerId && "text-destructive font-bold")}>{team1p2.firstName}</Link>
                          </p>
                        </div>
                        <div className={cn("flex flex-wrap items-center justify-center text-center text-xs font-semibold", team1EloChange >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400")}>
                            {team1EloChange >= 0 ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                            {Math.abs(team1EloChange).toFixed(1)}
                            <span className="text-muted-foreground font-normal ml-1">
                              ({team1EloChange >= 0 ? '+' : ''}{team1BaseEloChange.toFixed(1)} x{eloMultiplier.toFixed(2)})
                            </span>
                        </div>
                      </div>

                      {/* Score */}
                      <div className="text-center">
                        <span className="text-2xl font-bold">
                          {match.team1Score} - {match.team2Score}
                        </span>
                         <div className="flex items-center justify-center gap-2 mt-1 text-xs text-muted-foreground">
                          <Trophy className={`w-4 h-4 ${team1Won ? 'text-primary' : 'text-transparent'}`} />
                          <span>vs</span>
                          <Trophy className={`w-4 h-4 ${team2Won ? 'text-primary' : 'text-transparent'}`} />
                        </div>
                      </div>

                      {/* Team 2 (Red) */}
                      <div className="flex flex-col items-center gap-2 w-1/3">
                        <TeamAvatar player1={team2p1} player2={team2p2} />
                        <div className="text-center text-sm">
                          <p className="font-semibold text-red-600 dark:text-red-400">Red Team</p>
                           <p>
                            <Link href={`/players/${team2p1.id}`} className={cn("hover:underline inline-block py-2.5 -my-2.5", team2p1.id === topEloPlayerId && "text-primary font-bold", team2p1.id === bottomEloPlayerId && "text-destructive font-bold")}>{team2p1.firstName}</Link> & <Link href={`/players/${team2p2.id}`} className={cn("hover:underline inline-block py-2.5 -my-2.5", team2p2.id === topEloPlayerId && "text-primary font-bold", team2p2.id === bottomEloPlayerId && "text-destructive font-bold")}>{team2p2.firstName}</Link>
                          </p>
                        </div>
                         <div className={cn("flex flex-wrap items-center justify-center text-center text-xs font-semibold", team2EloChange >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400")}>
                            {team2EloChange >= 0 ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                            {Math.abs(team2EloChange).toFixed(1)}
                             <span className="text-muted-foreground font-normal ml-1">
                              ({team2EloChange >= 0 ? '+' : ''}{team2BaseEloChange.toFixed(1)} x{eloMultiplier.toFixed(2)})
                            </span>
                        </div>
                      </div>
                    </div>
                </CardContent>
              </Card>
            );
          })}
          {visibleCount < matches.length && (
            <Button
              variant="outline"
              className="w-full mt-4"
              onClick={() => setVisibleCount(prev => prev + 10)}
            >
              <Loader2 className="mr-2 h-4 w-4" />
              Load More
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
