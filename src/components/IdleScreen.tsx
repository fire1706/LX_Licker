'use client';

import { useState, useEffect, useCallback } from 'react';
import { PlayerWithOptionalStats } from '@/types';
import PlayerAvatar from '@/components/PlayerAvatar';
import { cn } from '@/lib/utils';
import { Crown, Skull, Trophy, Flame } from 'lucide-react';

const IDLE_TIMEOUT_MS = 2 * 60 * 1000; // 2 minutes

interface IdleScreenProps {
  players: PlayerWithOptionalStats[];
  isLoading: boolean;
}

export default function IdleScreen({ players, isLoading }: IdleScreenProps) {
  const [isIdle, setIsIdle] = useState(false);

  const resetTimer = useCallback(() => {
    setIsIdle(false);
  }, []);

  useEffect(() => {
    let timeout: NodeJS.Timeout;

    const startTimer = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => setIsIdle(true), IDLE_TIMEOUT_MS);
    };

    const handleActivity = () => {
      if (isIdle) {
        // First interaction after idle just dismisses the screen
        resetTimer();
      }
      startTimer();
    };

    // Listen for user activity
    const events = ['mousemove', 'keydown', 'mousedown', 'touchstart', 'scroll'];
    events.forEach(event => window.addEventListener(event, handleActivity));
    startTimer();

    return () => {
      clearTimeout(timeout);
      events.forEach(event => window.removeEventListener(event, handleActivity));
    };
  }, [isIdle, resetTimer]);

  if (!isIdle || isLoading || players.length === 0) return null;

  // Sort by ELO for display
  const sorted = [...players].sort((a, b) => (b.elo ?? 0) - (a.elo ?? 0));
  const topPlayer = sorted[0];
  const podium = sorted.slice(0, 3);
  const rest = sorted.slice(3, 10);

  return (
    <div
      className="fixed inset-0 z-50 bg-background/98 backdrop-blur-md flex flex-col items-center justify-center p-8 cursor-pointer animate-in fade-in duration-700"
      onClick={resetTimer}
    >
      {/* Title */}
      <div className="text-center mb-10 animate-in slide-in-from-top duration-500">
        <h1 className="text-5xl font-bold font-headline bg-gradient-to-r from-primary via-purple-400 to-primary bg-clip-text text-transparent">
          🏆 Kicker Leaderboard
        </h1>
        <p className="text-muted-foreground mt-2 text-lg">
          Touch anywhere to dismiss
        </p>
      </div>

      {/* Podium - Top 3 */}
      <div className="flex items-end justify-center gap-6 mb-10">
        {podium.length >= 2 && (
          <PodiumCard player={podium[1]} rank={2} className="animate-in slide-in-from-left duration-700 delay-200" />
        )}
        {podium.length >= 1 && (
          <PodiumCard player={podium[0]} rank={1} isTop className="animate-in slide-in-from-bottom duration-700 delay-100" />
        )}
        {podium.length >= 3 && (
          <PodiumCard player={podium[2]} rank={3} className="animate-in slide-in-from-right duration-700 delay-300" />
        )}
      </div>

      {/* Rest of leaderboard */}
      {rest.length > 0 && (
        <div className="w-full max-w-2xl space-y-2 animate-in fade-in duration-700 delay-500">
          {rest.map((player, i) => {
            const rank = i + 4;
            return (
              <div
                key={player.id}
                className="flex items-center gap-4 bg-card/50 rounded-lg p-3 border border-border/50"
              >
                <span className="text-xl font-bold text-muted-foreground w-8 text-center">{rank}</span>
                <PlayerAvatar player={player} className="h-10 w-10" />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{player.nickname || player.firstName}</span>
                    <span className="text-xs text-muted-foreground">{player.acronym}</span>
                  </div>
                  {/* Form dots */}
                  {player.form && player.form.length > 0 && (
                    <div className="flex gap-1 mt-0.5">
                      {player.form.map((r, j) => (
                        <div key={j} className={cn("w-2 h-2 rounded-full", r === 'W' ? "bg-green-400" : "bg-red-400")} />
                      ))}
                    </div>
                  )}
                </div>
                <span className="font-bold text-lg">{Math.round(player.elo ?? 1200)}</span>
                <span className="text-sm text-muted-foreground">
                  {player.wins ?? 0}W / {player.losses ?? 0}L
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PodiumCard({
  player,
  rank,
  isTop = false,
  className,
}: {
  player: PlayerWithOptionalStats;
  rank: number;
  isTop?: boolean;
  className?: string;
}) {
  const wins = player.wins ?? 0;
  const losses = player.losses ?? 0;
  const totalGames = wins + losses;
  const winRate = totalGames > 0 ? ((wins / totalGames) * 100).toFixed(0) : '0';

  const rankColors: Record<number, string> = {
    1: 'from-yellow-500/20 to-yellow-600/5 border-yellow-500/50',
    2: 'from-slate-300/20 to-slate-400/5 border-slate-400/50',
    3: 'from-amber-700/20 to-amber-800/5 border-amber-700/50',
  };

  const rankIcons: Record<number, string> = {
    1: '🥇',
    2: '🥈',
    3: '🥉',
  };

  return (
    <div
      className={cn(
        "flex flex-col items-center p-6 rounded-2xl border-2 bg-gradient-to-b w-52 transition-transform hover:scale-105",
        rankColors[rank],
        isTop && "w-60 pb-8",
        className
      )}
    >
      <span className="text-4xl mb-3">{rankIcons[rank]}</span>
      <PlayerAvatar player={player} className={cn("mb-3", isTop ? "h-24 w-24" : "h-16 w-16")} />
      <p className={cn("font-bold text-center", isTop ? "text-2xl" : "text-lg")}>
        {player.nickname || player.firstName}
      </p>
      <p className="text-xs text-muted-foreground">{player.acronym}</p>
      <p className={cn("font-bold mt-2", isTop ? "text-3xl text-primary" : "text-xl")}>
        {Math.round(player.elo ?? 1200)}
      </p>
      <p className="text-sm text-muted-foreground">{winRate}% Win Rate</p>
      {/* Form dots */}
      {player.form && player.form.length > 0 && (
        <div className="flex gap-1 mt-2">
          {player.form.map((r, i) => (
            <div key={i} className={cn("w-3 h-3 rounded-full", r === 'W' ? "bg-green-400" : "bg-red-400")} />
          ))}
        </div>
      )}
    </div>
  );
}
