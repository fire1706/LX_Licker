'use client';

import { format } from 'date-fns';
import { cn } from '@/lib/utils';

export interface FormEntry {
  matchId: string;
  date: string;
  team1: string[];
  team2: string[];
  team1Score: number;
  team2Score: number;
  result: 'W' | 'L';
}

/** Last results between two sides, oldest → newest, from the first side's point of view. */
export default function HeadToHeadForm({ form, sideName }: { form?: FormEntry[]; sideName: string }) {
  if (!form || form.length === 0) return null;
  const chronological = [...form].reverse();
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">
        Last {form.length} meeting{form.length === 1 ? '' : 's'} <span className="font-normal text-muted-foreground">(for {sideName}, newest on the right)</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {chronological.map(f => {
          const isSide1Team1 = f.result === 'W' ? f.team1Score > f.team2Score : f.team1Score < f.team2Score;
          const [mine, theirs] = isSide1Team1 ? [f.team1Score, f.team2Score] : [f.team2Score, f.team1Score];
          return (
            <div
              key={f.matchId}
              title={format(new Date(f.date), 'PP p')}
              className={cn(
                'flex min-w-[56px] flex-col items-center rounded-md border px-2 py-1',
                f.result === 'W' ? 'border-green-500/50 bg-green-500/10' : 'border-red-500/50 bg-red-500/10',
              )}
            >
              <span className={cn('text-sm font-bold', f.result === 'W' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400')}>{f.result}</span>
              <span className="text-xs tabular-nums">{mine}–{theirs}</span>
              <span className="text-[10px] text-muted-foreground">{format(new Date(f.date), 'd MMM')}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
