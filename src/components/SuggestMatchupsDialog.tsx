'use client';

import { ReactNode, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BrainCircuit, Check, Scale, Search, Shuffle } from 'lucide-react';
import { PlayerWithOptionalStats } from '@/types';
import PlayerAvatar from './PlayerAvatar';
import WinProbabilityBar from './match/WinProbabilityBar';
import { cn } from '@/lib/utils';
import { rankBalancedSplits, splitsOfFour, TeamSplit } from '@/lib/winProbability';

type SplitPlayer = { id: string; elo?: number; firstName: string; lastName: string };

interface SuggestMatchupsDialogProps {
  allPlayers: PlayerWithOptionalStats[];
  /** Called with [team1 ids, team2 ids]. Without it, the split opens in the match form. */
  onUseSplit?: (team1: [string, string], team2: [string, string]) => void;
  /** Players ticked when the dialog opens. */
  initialSelected?: string[];
  trigger?: ReactNode;
}

const MAX_SUGGESTIONS = 5;

const shuffle = <T,>(array: T[]): T[] => {
  const a = [...array];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export default function SuggestMatchupsDialog({ allPlayers, onUseSplit, initialSelected, trigger }: SuggestMatchupsDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [randomSplit, setRandomSplit] = useState<TeamSplit<SplitPlayer> | null>(null);

  const activePlayers = useMemo(
    () => (allPlayers ?? []).filter((p) => p.status === 'active'),
    [allPlayers],
  );
  const visiblePlayers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activePlayers;
    return activePlayers.filter((p) =>
      `${p.firstName} ${p.lastName} ${p.nickname ?? ''} ${p.acronym}`.toLowerCase().includes(q),
    );
  }, [activePlayers, query]);

  const selectedPlayers: SplitPlayer[] = useMemo(
    () => selected
      .map((id) => activePlayers.find((p) => p.id === id))
      .filter((p): p is PlayerWithOptionalStats => !!p)
      .map((p) => ({ id: p.id, elo: p.elo, firstName: p.firstName, lastName: p.lastName })),
    [selected, activePlayers],
  );

  const suggestions = useMemo(
    () => (randomSplit ? [randomSplit] : rankBalancedSplits(selectedPlayers, MAX_SUGGESTIONS)),
    [selectedPlayers, randomSplit],
  );

  const toggle = (id: string) => {
    setRandomSplit(null);
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen) {
      setSelected((initialSelected ?? []).filter((id) => activePlayers.some((p) => p.id === id)));
      setQuery('');
      setRandomSplit(null);
    }
    setOpen(isOpen);
  };

  const pickRandom = () => {
    if (selectedPlayers.length < 4) return;
    const four = shuffle(selectedPlayers).slice(0, 4);
    setRandomSplit(splitsOfFour(four)[0]);
  };

  const applySplit = (split: TeamSplit<SplitPlayer>) => {
    const t1: [string, string] = [split.team1[0].id, split.team1[1].id];
    const t2: [string, string] = [split.team2[0].id, split.team2[1].id];
    setOpen(false);
    if (onUseSplit) {
      onUseSplit(t1, t2);
    } else {
      router.push(`/new-match?t1p1=${t1[0]}&t1p2=${t1[1]}&t2p1=${t2[0]}&t2p2=${t2[1]}`);
    }
  };

  const nameOf = (p: SplitPlayer) => {
    const clash = activePlayers.some((o) => o.id !== p.id && o.firstName === p.firstName);
    return clash ? `${p.firstName} ${p.lastName.charAt(0)}.` : p.firstName;
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline">
            <BrainCircuit className="mr-2 h-4 w-4" />
            Fair teams
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        className="flex max-h-[90dvh] max-w-lg flex-col gap-3 p-4 sm:p-6"
        // Don't focus the search box on open: it would pop up the phone keyboard.
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Fair teams</DialogTitle>
          <DialogDescription>
            Tap who is at the table (4 or more). The fairest splits come first.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search players"
            className="h-11 pl-9"
            aria-label="Search players"
          />
        </div>

        <div className="grid max-h-56 grid-cols-4 gap-1 overflow-y-auto rounded-md border p-1 sm:grid-cols-5">
          {visiblePlayers.map((player) => {
            const isSelected = selected.includes(player.id);
            return (
              <button
                key={player.id}
                type="button"
                onClick={() => toggle(player.id)}
                aria-pressed={isSelected}
                aria-label={`${player.firstName} ${player.lastName}`}
                className={cn(
                  'relative flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-md p-1 text-xs transition-colors',
                  isSelected ? 'bg-primary/15 ring-2 ring-primary' : 'hover:bg-accent',
                )}
              >
                <PlayerAvatar player={player} className="h-11 w-11" />
                <span className="w-full truncate text-center font-medium">{player.firstName}</span>
                {isSelected && (
                  <span className="absolute right-1 top-1 rounded-full bg-primary p-0.5 text-primary-foreground">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </button>
            );
          })}
          {visiblePlayers.length === 0 && (
            <p className="col-span-full p-4 text-center text-sm text-muted-foreground">No players found.</p>
          )}
        </div>

        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{selected.length} selected</span>
          <div className="flex gap-2">
            {randomSplit ? (
              <Button variant="ghost" size="sm" onClick={() => setRandomSplit(null)}>
                <Scale className="mr-1 h-4 w-4" /> Fairest
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={pickRandom} disabled={selected.length < 4}>
              <Shuffle className="mr-1 h-4 w-4" /> Random
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {selected.length < 4 && (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Select at least {4 - selected.length} more player{4 - selected.length === 1 ? '' : 's'}.
            </p>
          )}
          {suggestions.map((split, i) => {
            const sittingOut = selectedPlayers.length > 4
              ? selectedPlayers.filter((p) => ![...split.team1, ...split.team2].some((q) => q.id === p.id))
              : [];
            return (
              <div key={i} className="rounded-lg border p-3">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center justify-between gap-2 text-sm font-medium">
                      <span className="truncate text-blue-600 dark:text-blue-400">{split.team1.map(nameOf).join(' & ')}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">vs</span>
                      <span className="truncate text-right text-red-600 dark:text-red-400">{split.team2.map(nameOf).join(' & ')}</span>
                    </div>
                    <WinProbabilityBar team1={split.team1WinProbability} compact />
                    {sittingOut.length > 0 && (
                      <p className="mt-1 truncate text-[11px] text-muted-foreground">
                        Sitting out: {sittingOut.map(nameOf).join(', ')}
                      </p>
                    )}
                  </div>
                  <Button size="sm" className="h-11 shrink-0" onClick={() => applySplit(split)}>
                    Use
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
