'use client';

import { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, Flame, Sparkles, Swords, TrendingUp, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { achievements as achievementDefs } from '@/lib/achievements';
import type { MatchEvent, MatchOutcome } from '@/lib/matchEvents';
import { cn } from '@/lib/utils';

interface MatchCelebrationProps {
  outcome: MatchOutcome;
  onDone: () => void;
  onRematch?: () => void;
}

/** Events worth a full-screen celebration (an upset alone only gets a toast). */
export function hasCelebration(outcome: MatchOutcome | null | undefined): boolean {
  return !!outcome?.events.some((e) => e.type !== 'upset');
}

const CONFETTI_COLORS = ['#3b82f6', '#ef4444', '#f59e0b', '#10b981', '#a855f7', '#ec4899'];

function Confetti() {
  // Deterministic pseudo-random pieces: no layout shift between renders.
  const pieces = Array.from({ length: 36 }, (_, i) => ({
    left: (i * 37) % 100,
    delay: ((i * 53) % 60) / 100,
    duration: 1.6 + ((i * 29) % 10) / 10,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    rotate: (i * 47) % 360,
  }));
  return (
    <div className="kc-confetti pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <style>{`
        @keyframes kc-fall {
          0% { transform: translate3d(0,-10vh,0) rotate(0deg); opacity: 1; }
          100% { transform: translate3d(0,105vh,0) rotate(540deg); opacity: 0.2; }
        }
        .kc-confetti span { position:absolute; top:0; width:8px; height:12px; border-radius:2px;
          animation-name: kc-fall; animation-timing-function: cubic-bezier(.3,.6,.5,1); animation-fill-mode: forwards; }
        @media (prefers-reduced-motion: reduce) { .kc-confetti { display:none; } }
      `}</style>
      {pieces.map((p, i) => (
        <span
          key={i}
          style={{
            left: `${p.left}%`,
            background: p.color,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            transform: `rotate(${p.rotate}deg)`,
          }}
        />
      ))}
    </div>
  );
}

function EventRow({ event, index }: { event: MatchEvent; index: number }) {
  let icon = <Sparkles className="h-6 w-6" />;
  let title = '';
  let detail = '';
  let tone = 'bg-primary/10 text-primary';

  switch (event.type) {
    case 'levelUp':
      icon = <TrendingUp className="h-6 w-6" />;
      title = `${event.name} reached level ${event.to}!`;
      detail = `Level ${event.from} → ${event.to}`;
      tone = 'bg-amber-500/15 text-amber-600 dark:text-amber-400';
      break;
    case 'achievement': {
      const Icon = achievementDefs[event.achievementId]?.Icon ?? Trophy;
      icon = <Icon className="h-6 w-6" />;
      title = `${event.name} unlocked ${event.achievementName}`;
      detail = event.description;
      tone = 'bg-violet-500/15 text-violet-600 dark:text-violet-400';
      break;
    }
    case 'streakBroken':
      icon = <Swords className="h-6 w-6" />;
      title = `Streak breaker!`;
      detail = `${event.brokenBy.join(' & ')} ended ${event.name}'s ${event.streak}-game win streak`;
      tone = 'bg-red-500/15 text-red-600 dark:text-red-400';
      break;
    case 'winStreak':
      icon = <Flame className="h-6 w-6" />;
      title = `${event.name} is on fire`;
      detail = `${event.streak} wins in a row`;
      tone = 'bg-orange-500/15 text-orange-600 dark:text-orange-400';
      break;
    case 'upset':
      icon = <Sparkles className="h-6 w-6" />;
      title = 'Upset!';
      detail = `${event.winners.join(' & ')} won with a ${Math.round(event.winProbability * 100)}% chance`;
      tone = 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
      break;
  }

  return (
    <li
      className="flex items-center gap-3 rounded-lg border bg-card p-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:fill-mode-both"
      style={{ animationDelay: `${150 + index * 120}ms` }}
    >
      <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full', tone)}>{icon}</span>
      <div className="min-w-0">
        <p className="font-semibold leading-tight">{title}</p>
        {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
      </div>
    </li>
  );
}

/** Full-screen result card shown after saving a match with something to celebrate. */
export default function MatchCelebration({ outcome, onDone, onRematch }: MatchCelebrationProps) {
  const doneRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    doneRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onDone(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  const { match, winnerNames, loserNames } = outcome;
  const hi = Math.max(match.team1Score, match.team2Score);
  const lo = Math.min(match.team1Score, match.team2Score);
  const winnersBlue = match.team1Score > match.team2Score;
  // Upsets first, then streaks, levels, achievements.
  const order: Record<MatchEvent['type'], number> = { upset: 0, streakBroken: 1, winStreak: 2, levelUp: 3, achievement: 4 };
  const events = [...outcome.events].sort((a, b) => order[a.type] - order[b.type]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Match result"
      className="fixed inset-0 z-50 flex items-end justify-center bg-background/80 p-3 backdrop-blur-sm sm:items-center motion-safe:animate-in motion-safe:fade-in-0"
    >
      <Confetti />
      <div className="relative w-full max-w-md rounded-2xl border bg-background p-5 shadow-2xl motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:slide-in-from-bottom-4">
        <div className="text-center">
          <Trophy className={cn('mx-auto h-10 w-10', winnersBlue ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400')} />
          <p className={cn('mt-2 text-lg font-bold', winnersBlue ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400')}>
            {winnerNames.join(' & ')}
          </p>
          <p className="text-4xl font-black tabular-nums">{hi}–{lo}</p>
          <p className="text-sm text-muted-foreground">vs {loserNames.join(' & ')}</p>
        </div>

        {/* Column-major: blue players on the left, red on the right. */}
        <div className="mt-3 grid grid-flow-col grid-cols-2 grid-rows-2 gap-x-4 gap-y-1 text-sm">
          {outcome.players.map((p) => {
            const delta = p.eloAfter - p.eloBefore;
            return (
              <div key={p.id} className="flex items-center justify-between gap-2">
                <span className={cn('truncate', p.team === 1 ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400')}>{p.name}</span>
                <span className={cn('flex items-center font-semibold tabular-nums', delta >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400')}>
                  {delta >= 0 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
                  {Math.abs(delta).toFixed(1)}
                </span>
              </div>
            );
          })}
        </div>

        <ul className="mt-4 max-h-[45dvh] space-y-2 overflow-y-auto">
          {events.map((e, i) => <EventRow key={i} event={e} index={i} />)}
        </ul>

        <div className="mt-5 grid grid-cols-2 gap-2">
          {onRematch ? (
            <Button variant="outline" size="lg" className="h-12" onClick={onRematch}>Rematch</Button>
          ) : <span />}
          <Button ref={doneRef} size="lg" className="h-12" onClick={onDone}>Done</Button>
        </div>
      </div>
    </div>
  );
}
