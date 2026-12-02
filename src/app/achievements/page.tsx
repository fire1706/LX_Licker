
'use client';

import { useEffect, useState } from 'react';
import { achievements as achievementDefs } from '@/lib/achievements';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Users, Star } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { Player } from '@/types';
import PlayerAvatar from '@/components/PlayerAvatar';

export default function AchievementsPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      setIsLoading(true);
      try {
        // We only need the raw player list to calculate achievement ownership.
        // We can fetch from the dashboard endpoint which is efficient.
        const res = await fetch('/api/stats/dashboard?period=all');
        if (!res.ok) throw new Error('Failed to fetch player data');
        const data = await res.json();
        setPlayers(data);
      } catch (error) {
        console.error("Failed to load achievements data:", error);
        setPlayers([]);
      } finally {
        setIsLoading(false);
      }
    }
    fetchData();
  }, []);

  const achievementList = Object.values(achievementDefs);
  const totalPlayers = players.length;

  const getOwners = (achievementId: string) =>
    players.filter(p => p.achievements.some(a => a.id === achievementId));

  if (isLoading) {
    return (
        <div className="container mx-auto p-4 md:p-6">
            <h1 className="text-2xl font-bold mb-6 font-headline">All Achievements</h1>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                    <Card key={i}>
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                           <Skeleton className="h-10 w-10" />
                           <Skeleton className="h-4 w-16" />
                        </CardHeader>
                        <CardContent className="space-y-2">
                            <Skeleton className="h-6 w-32" />
                            <Skeleton className="h-4 w-48" />
                            <Skeleton className="h-4 w-full mt-2" />
                        </CardContent>
                    </Card>
                ))}
            </div>
      </div>
    )
  }

  return (
    <div className="container mx-auto p-4 md:p-6">
      <h1 className="text-2xl font-bold mb-6 font-headline">Trophy Room</h1>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {achievementList.map((ach) => {
          const { Icon } = ach;
          const owners = getOwners(ach.id);
          const count = owners.length;
          const percentage = totalPlayers > 0 ? (count / totalPlayers) * 100 : 0;
          return (
            <Card key={ach.id} className="flex flex-col transition-shadow hover:shadow-lg">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <Icon className="w-10 h-10 text-primary" />
                 <div className="flex items-center gap-1 text-yellow-600 dark:text-yellow-400">
                    <Star className="w-5 h-5" />
                    <span className="font-bold text-lg">{ach.xp}</span>
                </div>
              </CardHeader>
              <CardContent className="flex-grow flex flex-col justify-between">
                <div>
                    <CardTitle className="text-lg mb-1">{ach.name}</CardTitle>
                    <CardDescription>{ach.description}</CardDescription>
                </div>
                 <div className="mt-4">
                    {owners.length > 0 && (
                      <div className="mb-3 flex items-center">
                        <div className="flex -space-x-2">
                          {owners.slice(0, 8).map(p => (
                            <span key={p.id} title={`${p.firstName} ${p.lastName}`} className="rounded-full ring-2 ring-card">
                              <PlayerAvatar player={p} className="h-8 w-8" />
                            </span>
                          ))}
                        </div>
                        {owners.length > 8 && <span className="ml-2 text-xs text-muted-foreground">+{owners.length - 8}</span>}
                      </div>
                    )}
                    <Progress value={percentage} className="h-2" />
                    <div className="flex items-center justify-between text-xs text-muted-foreground mt-2">
                        <div className="flex items-center">
                            <Users className="w-3 h-3 mr-1" />
                            <span>{count} / {totalPlayers} players have this</span>
                        </div>
                        <span>{percentage.toFixed(0)}%</span>
                    </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
