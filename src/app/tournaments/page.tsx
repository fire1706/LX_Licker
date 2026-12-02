
'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Shield, PlusCircle } from 'lucide-react';
import Link from 'next/link';
import { Player, Tournament } from '@/types';
import PlayerAvatar from '@/components/PlayerAvatar';
import { format } from 'date-fns';
import { useData } from '@/context/DataContext';

export default function TournamentsPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { dataVersion } = useData();
  const [players, setPlayers] = useState<Player[]>([]);

  useEffect(() => {
    fetch('/api/players')
      .then(res => (res.ok ? res.json() : []))
      .then(setPlayers)
      .catch(() => setPlayers([]));
  }, [dataVersion]);

  const teamAvatars = (t: Tournament, teamName?: string) => {
    const team = t.teams.find(team => team.name === teamName || team.id === teamName);
    if (!team) return null;
    const members = [team.player1, team.player2].map(id => players.find(p => p.id === id)).filter((p): p is Player => !!p);
    if (members.length === 0) return null;
    return (
      <div className="flex -space-x-2 shrink-0">
        {members.map(p => <PlayerAvatar key={p.id} player={p} className="h-8 w-8" />)}
      </div>
    );
  };

  const allTeamAvatars = (t: Tournament) => {
    const ids = t.teams.flatMap(team => [team.player1, team.player2]);
    const members = ids.map(id => players.find(p => p.id === id)).filter((p): p is Player => !!p);
    if (members.length === 0) return null;
    const shown = members.slice(0, 8);
    return (
      <div className="flex items-center">
        <div className="flex -space-x-2">
          {shown.map(p => <PlayerAvatar key={p.id} player={p} className="h-8 w-8" />)}
        </div>
        {members.length > shown.length && <span className="ml-2 text-xs text-muted-foreground">+{members.length - shown.length}</span>}
      </div>
    );
  };

  useEffect(() => {
    async function fetchTournaments() {
      setIsLoading(true);
      try {
        const res = await fetch('/api/tournaments');
        if (!res.ok) {
           console.warn("Could not fetch tournaments. Using empty list.");
           setTournaments([]);
           return;
        }
        const data = await res.json();
        setTournaments(data);
      } catch (error) {
        console.error("Failed to fetch tournaments:", error);
        setTournaments([]);
      } finally {
        setIsLoading(false);
      }
    }
    fetchTournaments();
  }, [dataVersion]);

  const activeTournaments = tournaments.filter(t => t.status === 'active');
  const pastTournaments = tournaments.filter(t => t.status === 'completed');

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold font-headline flex items-center gap-2">
          <Shield /> Tournaments
        </h1>
        <Link href="/tournaments/new">
          <Button>
            <PlusCircle className="mr-2" /> Create New
          </Button>
        </Link>
      </div>

      {isLoading ? (
        <div className="flex justify-center items-center py-20">
          <Loader2 className="w-12 h-12 animate-spin" />
        </div>
      ) : (
        <div>
          <h2 className="text-xl font-semibold mb-4">Active Tournaments</h2>
          {activeTournaments.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {activeTournaments.map(t => (
                <Card key={t.id} className="bg-primary/10 border-primary hover:shadow-lg transition-shadow">
                   <Link href={`/tournaments/${t.id}`}>
                      <CardHeader>
                          <CardTitle>{t.name}</CardTitle>
                          <CardDescription>Status: {t.status} | Type: {t.type} | Teams: {t.teams.length}</CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3">
                          {allTeamAvatars(t)}
                          <p className="text-sm text-muted-foreground">Tap to view matches and standings.</p>
                      </CardContent>
                  </Link>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="text-center py-20">
              <CardContent className="space-y-4">
                  <Shield className="w-16 h-16 mx-auto text-muted-foreground" />
                  <h3 className="text-lg font-semibold">No Active Tournaments</h3>
                  <p className="text-muted-foreground">Create a new tournament to get started!</p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <div className="mt-8">
        <h2 className="text-xl font-semibold mb-4">Past Tournaments</h2>
        {pastTournaments.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {pastTournaments.map(t => (
                    <Card key={t.id}>
                        <CardHeader>
                            <CardTitle>{t.name}</CardTitle>
                             <CardDescription>Completed on {format(new Date(t.createdAt), 'PPP')}</CardDescription>
                        </CardHeader>
                        <CardContent className="flex items-center gap-3">
                            {teamAvatars(t, t.winner)}
                            <p>Winner: <span className="font-semibold">{t.winner}</span></p>
                        </CardContent>
                    </Card>
                ))}
            </div>
        ) : (
             !isLoading && <p className="text-muted-foreground text-center py-10">No completed tournaments yet.</p>
        )}
      </div>
    </div>
  );
}
