'use client';

import { cn } from '@/lib/utils';
import { toPercentages } from '@/lib/winProbability';

interface WinProbabilityBarProps {
  /** Win probability of team 1 (blue), 0..1. */
  team1: number;
  label1?: string;
  label2?: string;
  compact?: boolean;
  className?: string;
}

/** Horizontal blue/red bar with each team's win chance. */
export default function WinProbabilityBar({ team1, label1 = 'Blue', label2 = 'Red', compact, className }: WinProbabilityBarProps) {
  const [p1, p2] = toPercentages(team1);
  return (
    <div className={cn('w-full', className)} aria-label={`Win probability: ${label1} ${p1}%, ${label2} ${p2}%`} role="img">
      {!compact && (
        <div className="mb-1 flex justify-between text-xs font-medium text-muted-foreground">
          <span>{label1} {p1}%</span>
          <span className="uppercase tracking-wide">Win chance</span>
          <span>{p2}% {label2}</span>
        </div>
      )}
      <div className={cn('flex w-full overflow-hidden rounded-full bg-muted', compact ? 'h-2' : 'h-3')}>
        <div className="bg-blue-500 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${p1}%` }} />
        <div className="bg-red-500 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${p2}%` }} />
      </div>
      {compact && (
        <div className="mt-0.5 flex justify-between text-[11px] font-semibold tabular-nums">
          <span className="text-blue-600 dark:text-blue-400">{p1}%</span>
          <span className="text-red-600 dark:text-red-400">{p2}%</span>
        </div>
      )}
    </div>
  );
}
