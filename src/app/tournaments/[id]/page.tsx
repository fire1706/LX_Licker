
'use client';

import { useEffect, useState, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Tournament, TournamentMatch, LeagueStanding, Player, TournamentTeam } from '@/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Swords, Trophy, ChevronsRight, Trash2, ShieldCheck, SkipForward, Edit, ArrowRight, Tv, Printer } from 'lucide-react';
import Link from 'next/link';
import { DoubleElimBoard } from '@/components/tournament/BracketViews';
import { DoubleElimBracket, isDoubleElimBracket } from '@/lib/doubleElimination';
import { TOURNAMENT_TYPE_LABELS } from '@/lib/tournamentViews';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from '@/components/ui/input';
import { useData } from '@/context/DataContext';
import { useToast } from '@/hooks/use-toast';
import PlayerAvatar from '@/components/PlayerAvatar';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';

type TournamentWithMatches = Tournament & { matchesData: TournamentMatch[] };

const ScoreEntryDialog = ({
  match,
  isOpen,
  onClose,
  onSave,
  noDraws = false,
}: {
  match: TournamentMatch | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: () => void;
  noDraws?: boolean;
}) => {
  const [team1Score, setTeam1Score] = useState(0);
  const [team2Score, setTeam2Score] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (match) {
      setTeam1Score(match.team1Score || 0);
      setTeam2Score(match.team2Score || 0);
    }
  }, [match]);

  const handleSave = async () => {
    if (!match) return;
    
    if (match.roundName?.includes('Golden Goal') && team1Score === team2Score) {
         toast({ variant: 'destructive', title: 'Invalid Score', description: 'Golden Goal match cannot end in a draw.' });
        return;
    }
    if (noDraws && team1Score === team2Score) {
        toast({ variant: 'destructive', title: 'Invalid Score', description: 'This match needs a winner (no draws).' });
        return;
    }


    setIsSaving(true);
    try {
      const res = await fetch(`/api/tournaments/matches/${match.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          team1Score,
          team2Score,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to update tournament match.');
      }

      toast({
        title: "Match Score Saved!",
        description: "The tournament has been updated.",
      });
      onSave(); // Trigger a refresh
    } catch (error) {
      console.error('Failed to update tournament match', error);
      toast({ variant: 'destructive', title: 'Could not save the score', description: error instanceof Error ? error.message : undefined });
    } finally {
      setIsSaving(false);
      onClose();
    }
  };

  if (!match) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enter Score</DialogTitle>
          <DialogDescription>
            Record the result for {match.roundName?.includes('Golden Goal') ? 'the Golden Goal match' : 'the match'} between {match.team1Name} and {match.team2Name}.
             {match.roundName?.includes('Golden Goal') && <p className="font-bold text-primary">First team to score wins!</p>}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4 items-end">
          <div className="space-y-2">
            <Label htmlFor="team1Score">{match.team1Name} Score</Label>
            <Input
              id="team1Score"
              type="number"
              value={team1Score}
              onChange={(e) => setTeam1Score(Number(e.target.value))}
              className="text-2xl h-16 text-center font-bold"
            />
          </div>
           <div className="space-y-2">
            <Label htmlFor="team2Score">{match.team2Name} Score</Label>
            <Input
              id="team2Score"
              type="number"
              value={team2Score}
              onChange={(e) => setTeam2Score(Number(e.target.value))}
              className="text-2xl h-16 text-center font-bold"
            />
          </div>
        </div>
        <AlertDialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save Score
          </Button>
        </AlertDialogFooter>
      </DialogContent>
    </Dialog>
  );
};


const LeagueStandings = ({ standings, teams = [], players = [] }: { standings?: LeagueStanding[], teams?: Tournament['teams'], players?: Player[] }) => {
    const teamPlayers = (teamId: string) => {
        const team = teams.find(t => t.id === teamId);
        if (!team) return [];
        return [team.player1, team.player2].map(id => players.find(p => p.id === id)).filter((p): p is Player => !!p);
    };
    if (!standings) return null;

    const sortedStandings = [...standings].sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
        if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
        return a.teamName.localeCompare(b.teamName);
    });

    return (
        <Card>
            <CardHeader>
                <CardTitle>League Standings</CardTitle>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className="w-10">#</TableHead>
                            <TableHead>Team</TableHead>
                            <TableHead className="text-center">P</TableHead>
                            <TableHead className="text-center">W</TableHead>
                            <TableHead className="text-center">D</TableHead>
                            <TableHead className="text-center">L</TableHead>
                            <TableHead className="text-center">GF</TableHead>
                            <TableHead className="text-center">GA</TableHead>
                            <TableHead className="text-center">GD</TableHead>
                            <TableHead className="text-center">Pts</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {sortedStandings.map((s, index) => (
                            <TableRow key={s.teamId} className={cn(index === 0 && "bg-amber-100/50 dark:bg-amber-900/20")}>
                                <TableCell className="font-bold">{index + 1}</TableCell>
                                <TableCell className="font-medium">
                                    <div className="flex items-center gap-2">
                                        <div className="flex -space-x-2 shrink-0">
                                            {teamPlayers(s.teamId).map(p => <PlayerAvatar key={p.id} player={p} className="w-6 h-6" />)}
                                        </div>
                                        <span className="truncate">{s.teamName}</span>
                                    </div>
                                </TableCell>
                                <TableCell className="text-center">{s.played}</TableCell>
                                <TableCell className="text-center">{s.wins}</TableCell>
                                <TableCell className="text-center">{s.draws}</TableCell>
                                <TableCell className="text-center">{s.losses}</TableCell>
                                <TableCell className="text-center">{s.goalsFor}</TableCell>
                                <TableCell className="text-center">{s.goalsAgainst}</TableCell>
                                <TableCell className="text-center">{s.goalDifference > 0 ? `+${s.goalDifference}` : s.goalDifference}</TableCell>
                                <TableCell className="text-center font-bold">{s.points}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    );
};

const MatchList = ({ matches, players, onPlayMatch }: { matches: TournamentMatch[], players: Player[], onPlayMatch: (match: TournamentMatch) => void }) => {
    const upcomingMatches = matches.filter(m => !m.isCompleted && !m.isBye).sort((a,b) => (a.round || 0) - (b.round || 0));
    const completedMatches = matches.filter(m => m.isCompleted && !m.isBye).sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    
    const getPlayer = (id: string) => players.find(p => p.id === id);

    const TeamDisplay = ({ teamName, playerIds }: { teamName: string, playerIds: string[] }) => {
        const p1 = getPlayer(playerIds[0]);
        const p2 = getPlayer(playerIds[1]);
        return (
            <div className="flex items-center gap-2 text-sm min-w-0">
                {p1 && p2 && (
                    <div className="flex -space-x-2 shrink-0">
                        <PlayerAvatar player={p1} className="w-7 h-7" />
                        <PlayerAvatar player={p2} className="w-7 h-7" />
                    </div>
                )}
                <div className="flex flex-col min-w-0">
                    <span className="font-bold truncate">{teamName}</span>
                    {p1 && p2 && <span className="text-xs text-muted-foreground">{p1.acronym} & {p2.acronym}</span>}
                </div>
            </div>
        )
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle>Matches</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
                <div>
                    <h3 className="font-semibold mb-2">Upcoming</h3>
                    {upcomingMatches.length > 0 ? (
                        <div className="space-y-2">
                            {upcomingMatches.map(match => (
                                <Card key={match.id} className={cn("p-3", match.roundName?.includes('Golden Goal') && "border-primary bg-primary/10")}>
                                    <div className="flex items-center justify-between">
                                        <div className="flex flex-col gap-1">
                                            {match.roundName && !match.roundName.includes('Golden Goal') && (
                                                <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{match.roundName}</span>
                                            )}
                                            <TeamDisplay teamName={match.team1Name} playerIds={match.team1} />
                                            <span className="text-xs self-center">vs</span>
                                            <TeamDisplay teamName={match.team2Name} playerIds={match.team2} />
                                        </div>
                                         {match.roundName?.includes('Golden Goal') && <p className="text-primary font-bold text-sm">Golden Goal!</p>}
                                        <Button size="sm" onClick={() => onPlayMatch(match)}>
                                            <Edit className="mr-2 h-4 w-4" /> Score
                                        </Button>
                                    </div>
                                </Card>
                            ))}
                        </div>
                    ) : (
                        <p className="text-sm text-muted-foreground">All matches have been played!</p>
                    )}
                </div>
                 <div>
                    <h3 className="font-semibold mb-2">Completed</h3>
                    {completedMatches.length > 0 ? (
                        <div className="space-y-2">
                             {completedMatches.map(match => (
                                <Card key={match.id} className="p-3 bg-muted/50">
                                    <div className="flex items-center justify-between">
                                        <TeamDisplay teamName={match.team1Name} playerIds={match.team1} />
                                        <div className="flex items-center gap-2">
                                            <span className="font-bold text-lg">{match.team1Score} - {match.team2Score}</span>
                                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onPlayMatch(match)}>
                                                <Edit className="h-4 w-4" />
                                            </Button>
                                        </div>
                                        <TeamDisplay teamName={match.team2Name} playerIds={match.team2} />
                                    </div>
                                    {match.roundName?.includes('Golden Goal') && <p className="text-primary font-bold text-xs text-center mt-1">Golden Goal Tie-breaker</p>}
                                </Card>
                            ))}
                        </div>
                    ) : (
                         <p className="text-sm text-muted-foreground">No matches completed yet.</p>
                    )}
                </div>
            </CardContent>
        </Card>
    );
};

const CupBracket = ({ tournament, players, onAdvanceRound, isAdvancing, canAdvance }: { tournament: TournamentWithMatches, players: Player[], onAdvanceRound: () => void, isAdvancing: boolean, canAdvance: boolean }) => {
    
    const getPlayer = (id: string | null): Player | undefined => {
        if (!id) return undefined;
        return players.find(p => p.id === id);
    };

    const TeamInMatch = ({ name, playerIds, score, isWinner, isBye, isGoldenGoal }: { name: string, playerIds: string[], score?: number, isWinner?: boolean, isBye?: boolean, isGoldenGoal?: boolean }) => {
        const p1 = getPlayer(playerIds[0]);
        const p2 = getPlayer(playerIds[1]);

        if (isBye) {
            return (
                <div className="flex justify-between items-center p-2 rounded-md bg-muted/50">
                    <div className="flex items-center gap-2">
                         <div className="flex -space-x-3">
                            {p1 && <PlayerAvatar player={p1} className="w-6 h-6" />}
                            {p2 && <PlayerAvatar player={p2} className="w-6 h-6" />}
                        </div>
                        <span className="font-bold">{name}</span>
                    </div>
                    <div className="flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
                        <SkipForward className="w-3 h-3"/>
                        <span>BYE</span>
                    </div>
                </div>
            )
        }

        return (
            <div className={cn("flex justify-between items-center p-2", isWinner ? "font-bold text-foreground" : "text-muted-foreground", isGoldenGoal && isWinner && "text-primary")}>
                <div className="flex items-center gap-2">
                    <div className="flex -space-x-3">
                        {p1 && <PlayerAvatar player={p1} className="w-6 h-6" />}
                        {p2 && <PlayerAvatar player={p2} className="w-6 h-6" />}
                    </div>
                    <span>{name}</span>
                </div>
                <span className={cn("font-semibold", isWinner ? "text-primary" : "")}>{score}</span>
            </div>
        );
    };
    
    const rounds = useMemo(() => {
        const groupedByRound: { [key: number]: TournamentMatch[] } = {};
        tournament.matchesData.forEach(match => {
            const round = match.round || 1;
            if (!groupedByRound[round]) groupedByRound[round] = [];
            groupedByRound[round].push(match);
        });
        
        return Object.keys(groupedByRound).map(Number).sort((a, b) => a - b).map(roundNum => {
            const matches = groupedByRound[roundNum];
            const pairings: { team1Name: string, team2Name: string | null, team1Ids: string[], team2Ids: string[] | null, score1: number, score2: number, winner: string | null, isBye: boolean, isGoldenGoal: boolean }[] = [];
            
            const processedPairings = new Set<string>();

            matches.forEach(match => {
                 if (match.roundName?.includes('Golden Goal') && match.isCompleted) {
                    const winner = match.team1Score > match.team2Score ? match.team1Name : match.team2Name;
                    const key = [match.team1Name, match.team2Name].sort().join('-');
                    const existingPairing = pairings.find(p => [p.team1Name, p.team2Name].sort().join('-') === key);
                    if (existingPairing) {
                        existingPairing.winner = winner;
                        existingPairing.isGoldenGoal = true;
                    }
                    return;
                }

                if (match.isBye) {
                    pairings.push({
                        team1Name: match.team1Name,
                        team1Ids: match.team1,
                        team2Name: null,
                        team2Ids: null,
                        score1: 0,
                        score2: 0,
                        winner: match.team1Name,
                        isBye: true,
                        isGoldenGoal: false,
                    });
                    return;
                }

                const pairingKey = [match.team1Name, match.team2Name].sort().join('-');
                if(processedPairings.has(pairingKey)) return;

                const relatedMatches = matches.filter(m => !m.isBye && !m.roundName?.includes('Golden Goal') && [m.team1Name, m.team2Name].sort().join('-') === pairingKey);
                processedPairings.add(pairingKey);
                
                const score1 = relatedMatches.reduce((acc, m) => acc + (m.team1Name === match.team1Name ? m.team1Score : m.team2Score), 0);
                const score2 = relatedMatches.reduce((acc, m) => acc + (m.team1Name === match.team2Name ? m.team1Score : m.team2Score), 0);
                
                let winner: string | null = null;
                if (relatedMatches.every(m => m.isCompleted)) {
                    if (score1 > score2) winner = match.team1Name;
                    if (score2 > score1) winner = match.team2Name;
                    // if it's a draw, winner remains null for now
                }

                pairings.push({ 
                    team1Name: match.team1Name,
                    team2Name: match.team2Name,
                    team1Ids: match.team1,
                    team2Ids: match.team2,
                    score1,
                    score2,
                    winner,
                    isBye: false,
                    isGoldenGoal: false,
                });
            });

            return { round: roundNum, name: matches[0]?.roundName?.split(' - ')[0] || 'Round', pairings };
        });
    }, [tournament, players]);

    return (
        <Card>
            <CardHeader>
                <CardTitle>Cup Bracket</CardTitle>
                {canAdvance && (
                     <Button onClick={onAdvanceRound} disabled={isAdvancing}>
                        {isAdvancing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
                        Advance to Next Round
                    </Button>
                )}
            </CardHeader>
            <CardContent className="overflow-x-auto p-4">
                <div className="flex gap-8 min-w-max items-center">
                    {rounds.map((round, roundIndex) => (
                        <div key={round.round} className="flex items-center gap-8">
                             <div className="flex flex-col gap-8 justify-around">
                                <h3 className="text-lg font-semibold text-center mb-4">{round.name}</h3>
                                {round.pairings.map((pairing, pairingIndex) => (
                                    <div key={pairingIndex} className="relative flex items-center">
                                        {pairing.isBye ? (
                                            <div className="w-64">
                                                <TeamInMatch name={pairing.team1Name} playerIds={pairing.team1Ids} isBye />
                                            </div>
                                        ) : (
                                            <div className="w-64 bg-muted/30 rounded-lg border">
                                                <TeamInMatch name={pairing.team1Name} playerIds={pairing.team1Ids} score={pairing.score1} isWinner={pairing.winner === pairing.team1Name} isGoldenGoal={pairing.isGoldenGoal} />
                                                <div className="border-t border-dashed"></div>
                                                {pairing.team2Name && pairing.team2Ids && (
                                                    <TeamInMatch name={pairing.team2Name} playerIds={pairing.team2Ids} score={pairing.score2} isWinner={pairing.winner === pairing.team2Name} isGoldenGoal={pairing.isGoldenGoal} />
                                                )}
                                                {pairing.winner === null && !pairing.isBye && <p className="text-xs text-center text-amber-600 dark:text-amber-400 font-semibold p-1">Draw! Golden Goal required.</p>}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                           
                            {roundIndex < rounds.length -1 && (
                               <div className="flex items-center h-full">
                                    <ChevronsRight className="w-8 h-8 text-muted-foreground" />
                               </div>
                            )}
                        </div>
                    ))}
                    {tournament.winner && (
                        <div className="text-center pl-8">
                            <Trophy className="mx-auto w-16 h-16 text-yellow-600 dark:text-yellow-400"/>
                            <p className="font-bold text-2xl mt-2">{tournament.winner}</p>
                            <p className="text-muted-foreground">Tournament Winner!</p>
                        </div>
                    )}
                </div>
            </CardContent>
        </Card>
    );
};


export default function TournamentDetailPage() {
    const params = useParams();
    const router = useRouter();
    const tournamentId = Array.isArray(params.id) ? params.id[0] : params.id;
    const [tournament, setTournament] = useState<TournamentWithMatches | null>(null);
    const [players, setPlayers] = useState<Player[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isConfirmOpen, setIsConfirmOpen] = useState(false);
    const [authCode, setAuthCode] = useState('');
    const [authError, setAuthError] = useState('');
    const { refreshData } = useData();
    const { toast } = useToast();

    // State for the score entry dialog
    const [isScoreDialogOpen, setIsScoreDialogOpen] = useState(false);
    const [matchToScore, setMatchToScore] = useState<TournamentMatch | null>(null);

    // State for advancing cup rounds
    const [isAdvancing, setIsAdvancing] = useState(false);

    const fetchData = async () => {
        if (!tournamentId) return;
        setIsLoading(true);
        try {
            const [tournamentRes, playersRes] = await Promise.all([
                fetch(`/api/tournaments/${tournamentId}`),
                fetch('/api/players')
            ]);
            
            if (!tournamentRes.ok) throw new Error('Failed to fetch tournament details');
            if (!playersRes.ok) throw new Error('Failed to fetch players');

            const tournamentData = await tournamentRes.json();
            const playersData = await playersRes.json();

            setTournament(tournamentData);
            setPlayers(playersData);

        } catch (error) {
            console.error(error);
            setTournament(null);
            setPlayers([]);
        } finally {
            setIsLoading(false);
        }
    }

    useEffect(() => {
        fetchData();
    }, [tournamentId]);
    
    const handleDeleteTournament = async () => {
        if (authCode !== 'Alto') {
            setAuthError('Incorrect code. Please try again.');
            return;
        }

        try {
            const res = await fetch(`/api/tournaments/${tournamentId}`, {
                method: 'DELETE'
            });

            if (!res.ok) {
                throw new Error('Failed to delete tournament');
            }

            toast({
                title: "Tournament Deleted",
                description: `The "${tournament?.name}" tournament has been removed.`,
            });
            refreshData();
            router.push('/tournaments');

        } catch (error) {
             toast({
                variant: "destructive",
                title: "Deletion Failed",
                description: "Could not delete the tournament.",
            });
        } finally {
            setIsConfirmOpen(false);
            setAuthCode('');
            setAuthError('');
        }
    }
    
    const resetDialog = () => {
        setAuthCode('');
        setAuthError('');
    }

    const handlePlayMatch = (match: TournamentMatch) => {
        setMatchToScore(match);
        setIsScoreDialogOpen(true);
    };

    const handleDialogClose = () => {
        setIsScoreDialogOpen(false);
        setMatchToScore(null);
    };
    
    const handleScoreSaved = () => {
        fetchData(); // Refetch data after a score is saved
    };

    const { canAdvance, currentRound, winningTeams, allMatchesInRound } = useMemo(() => {
        if (!tournament || tournament.type !== 'cup' || tournament.status === 'completed') {
            return { canAdvance: false, currentRound: 0, winningTeams: [], allMatchesInRound: [] };
        }

        const rounds = Array.from(new Set(tournament.matchesData.map(m => m.round || 1))).sort((a, b) => a - b);
        if (rounds.length === 0) {
            return { canAdvance: false, currentRound: 0, winningTeams: [], allMatchesInRound: [] };
        }

        const lastRoundNum = rounds[rounds.length - 1];
        const lastRoundMatches = tournament.matchesData.filter(m => m.round === lastRoundNum);

        if (lastRoundMatches.every(m => m.isCompleted)) {
            const winners = new Set<string>();
            const processedPairings = new Set<string>();
            
            for (const match of lastRoundMatches) {
                 if (match.isBye) {
                    winners.add(match.team1Name);
                    continue;
                }
                 // Handle Golden Goal winner
                 if (match.roundName?.includes('Golden Goal')) {
                    const winner = match.team1Score > match.team2Score ? match.team1Name : match.team2Name;
                    winners.add(winner);
                    continue;
                 }


                const pairingKey = [match.team1Name, match.team2Name].sort().join('-');
                if (processedPairings.has(pairingKey)) continue;

                const relatedMatches = lastRoundMatches.filter(m => !m.isBye && !m.roundName?.includes('Golden Goal') && [m.team1Name, m.team2Name].sort().join('-') === pairingKey);
                
                const score1 = relatedMatches.reduce((acc, m) => acc + (m.team1Name === match.team1Name ? m.team1Score : m.team2Score), 0);
                const score2 = relatedMatches.reduce((acc, m) => acc + (m.team1Name === match.team2Name ? m.team1Score : m.team2Score), 0);
                
                if (score1 > score2) winners.add(match.team1Name);
                else if (score2 > score1) winners.add(match.team2Name);
                // On a draw, no winner is added. The advance logic will handle it.

                processedPairings.add(pairingKey);
            }
            
            const winnerTeamObjects = Array.from(winners).map(name => tournament.teams.find(t => t.name === name)).filter(Boolean) as TournamentTeam[];
            
            return { canAdvance: true, currentRound: lastRoundNum, winningTeams: winnerTeamObjects, allMatchesInRound: lastRoundMatches };
        }

        return { canAdvance: false, currentRound: lastRoundNum, winningTeams: [], allMatchesInRound: [] };
    }, [tournament]);

    const handleAdvanceRound = async () => {
        if (!tournamentId || !canAdvance) return;
        setIsAdvancing(true);
        try {
            const res = await fetch(`/api/tournaments/${tournamentId}/advance`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ teams: winningTeams, currentRound, allMatchesInRound }),
            });

            const result = await res.json();

            if (!res.ok) {
                let errorMsg = 'Failed to advance round.';
                try {
                    const errorData = await res.json();
                    errorMsg = errorData.error || errorMsg;
                } catch(e) {
                    // Not a JSON error, use default.
                }
                throw new Error(errorMsg);
            }
            
            toast({
                title: 'Round Update',
                description: result.message
            });
            fetchData(); // Refresh the tournament data
        } catch (error) {
            console.error('Failed to advance round:', error);
            const message = error instanceof Error ? error.message : 'An unknown error occurred.';
            toast({
                variant: 'destructive',
                title: 'Error Advancing Round',
                description: message,
            });
        } finally {
            setIsAdvancing(false);
        }
    };


    if (isLoading) {
        return (
            <div className="container mx-auto p-4 md:p-6 flex justify-center items-center">
                <Loader2 className="w-12 h-12 animate-spin" />
            </div>
        );
    }

    if (!tournament) {
        return (
            <div className="container mx-auto p-4 md:p-6">
                <p className="text-center">Tournament not found.</p>
            </div>
        );
    }
    
    return (
        <div className="container mx-auto p-4 md:p-6 space-y-6">
            <header className="flex justify-between items-start">
                <div>
                    <h1 className="text-3xl font-bold font-headline">{tournament.name}</h1>
                    <p className="text-muted-foreground">{TOURNAMENT_TYPE_LABELS[tournament.type] ?? tournament.type} Tournament</p>
                    <div className="flex gap-2 mt-3">
                        <Button asChild variant="outline" size="sm">
                            <Link href={`/tournaments/${tournament.id}/tv`} target="_blank"><Tv className="mr-2 h-4 w-4" /> TV view</Link>
                        </Button>
                        <Button asChild variant="outline" size="sm">
                            <Link href={`/tournaments/${tournament.id}/tv?print=1`} target="_blank"><Printer className="mr-2 h-4 w-4" /> Print</Link>
                        </Button>
                    </div>
                    {tournament.status === 'completed' && tournament.winner && (
                        <div className="mt-4 inline-flex items-center gap-2 bg-yellow-100 dark:bg-yellow-900/50 text-yellow-800 dark:text-yellow-300 px-4 py-2 rounded-lg">
                            <Trophy className="w-6 h-6" />
                            <span className="font-bold">Winner: {tournament.winner}</span>
                        </div>
                    )}
                </div>
                 <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
                    <AlertDialogTrigger asChild>
                       {tournament.status !== 'completed' && (
                         <Button variant="destructive">
                            <Trash2 className="mr-2 h-4 w-4" /> Delete Tournament
                        </Button>
                       )}
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This action cannot be undone. This will permanently delete the tournament and all its matches. Please enter the authorization code to confirm.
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
                        <AlertDialogAction onClick={handleDeleteTournament}>Delete</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
            </header>

            {tournament.type === 'league' && (
                <>
                    <LeagueStandings standings={tournament.standings} teams={tournament.teams} players={players} />
                    <MatchList matches={tournament.matchesData} players={players} onPlayMatch={handlePlayMatch} />
                </>
            )}

            {tournament.type === 'cup' && (
                <>
                    <CupBracket 
                        tournament={tournament} 
                        players={players} 
                        onAdvanceRound={handleAdvanceRound}
                        isAdvancing={isAdvancing}
                        canAdvance={canAdvance}
                    />
                    <MatchList matches={tournament.matchesData} players={players} onPlayMatch={handlePlayMatch} />
                </>
            )}
            
            {tournament.type === 'double_elimination' && isDoubleElimBracket(tournament.bracket) && (
                <>
                    <Card>
                        <CardHeader>
                            <CardTitle>Double Elimination Bracket</CardTitle>
                            <CardDescription>
                                Winners advance automatically once a score is saved. A team is out after its second loss.
                                {(tournament.bracket as DoubleElimBracket).bracketReset && ' The grand final is replayed if the losers-bracket team wins it.'}
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <DoubleElimBoard
                                bracket={tournament.bracket as DoubleElimBracket}
                                teams={tournament.teams}
                                matches={tournament.matchesData}
                                players={players}
                                variant="page"
                            />
                        </CardContent>
                    </Card>
                    <MatchList matches={tournament.matchesData} players={players} onPlayMatch={handlePlayMatch} />
                </>
            )}

            <ScoreEntryDialog
                noDraws={tournament.type === 'double_elimination'}
                isOpen={isScoreDialogOpen}
                match={matchToScore}
                onClose={handleDialogClose}
                onSave={handleScoreSaved}
            />

        </div>
    );
}

    