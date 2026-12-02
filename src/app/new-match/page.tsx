'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowDown, ArrowLeftRight, ArrowUp, Info, Loader2, Minus, Plus, Scale, Search, Swords, Users, X } from 'lucide-react';
import { useData } from '@/context/DataContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { Match, Player } from '@/types';
import type { MatchOutcome } from '@/lib/matchEvents';
import PlayerAvatar from '@/components/PlayerAvatar';
import SuggestMatchupsDialog from '@/components/SuggestMatchupsDialog';
import WinProbabilityBar from '@/components/match/WinProbabilityBar';
import MatchCelebration, { hasCelebration } from '@/components/match/MatchCelebration';
import { potentialEloChange, rankBalancedSplits, winProbability } from '@/lib/winProbability';

/** Slot order: blue 1, blue 2, red 1, red 2. */
type Slots = [string | null, string | null, string | null, string | null];
const EMPTY_SLOTS: Slots = [null, null, null, null];
const SLOT_TEAM = [1, 1, 2, 2] as const;
/** Default goals to win; the admin page can change it (MATCH_TARGET_SCORE). */
const DEFAULT_WIN_SCORE = 11;
const DRAG_MIME = 'text/x-kicker';

function validate(slots: Slots, t1: number, t2: number, WIN_SCORE: number): string | null {
  if (slots.some((s) => !s)) return 'Pick 4 players.';
  if (new Set(slots).size !== 4) return 'Each player can only be selected once.';
  if (t1 === t2) return 'Scores cannot be a draw.';
  if (t1 < WIN_SCORE && t2 < WIN_SCORE) return `One team must have at least ${WIN_SCORE}.`;
  return null;
}

function firstNameLabel(p: Player, all: Player[]) {
  const clash = all.some((o) => o.id !== p.id && o.firstName === p.firstName);
  return clash ? `${p.firstName} ${p.lastName.charAt(0)}.` : p.firstName;
}

// ------------------------------------------------------------------ pieces

function ScoreStepper({ team, value, onChange }: { team: 1 | 2; value: number; onChange: (v: number) => void }) {
  const color = team === 1 ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400';
  return (
    <div className={cn('rounded-xl border-2 p-2', team === 1 ? 'border-blue-500/40' : 'border-red-500/40')}>
      <p className={cn('text-center text-xs font-bold uppercase tracking-wide', color)}>{team === 1 ? 'Blue' : 'Red'}</p>
      <div className="flex items-center justify-between gap-0.5">
        <Button
          type="button" variant="secondary" className="h-12 w-12 shrink-0 rounded-full p-0"
          onClick={() => onChange(Math.max(0, value - 1))} aria-label={`${team === 1 ? 'Blue' : 'Red'} score minus one`}
        >
          <Minus className="h-6 w-6" />
        </Button>
        <span className={cn('min-w-[2ch] text-center text-4xl font-black tabular-nums', color)} aria-live="polite">{value}</span>
        <Button
          type="button" variant="secondary" className="h-12 w-12 shrink-0 rounded-full p-0"
          onClick={() => onChange(Math.min(99, value + 1))} aria-label={`${team === 1 ? 'Blue' : 'Red'} score plus one`}
        >
          <Plus className="h-6 w-6" />
        </Button>
      </div>
    </div>
  );
}

function EloDisplay({ title, win, loss, colorClass }: { title: string; win: number; loss: number; colorClass: string }) {
  return (
    <div className="flex-1 text-center">
      <p className={cn('text-sm font-bold', colorClass)}>{title}</p>
      <div className="mt-0.5 flex items-center justify-center gap-3 text-sm">
        <span className="flex items-center gap-0.5 font-semibold text-green-600 dark:text-green-400"><ArrowUp size={14} /> +{win.toFixed(1)}</span>
        <span className="flex items-center gap-0.5 font-semibold text-red-600 dark:text-red-400"><ArrowDown size={14} /> {loss.toFixed(1)}</span>
      </div>
    </div>
  );
}

function EloBreakdown() {
  const rows = Array.from({ length: 10 }, (_, i) => {
    const diff = i + 2;
    return { diff, multiplier: (1 + Math.pow((diff - 2) / 9, 2)).toFixed(2) };
  });
  return (
    <details className="group rounded-lg border p-4 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-medium">
        <Info className="h-4 w-4" /> How is ELO calculated?
      </summary>
      <div className="mt-3 space-y-2 text-muted-foreground">
        <p>Each player&apos;s change is a <code>baseChange</code> adjusted by a margin-of-victory multiplier:</p>
        <code className="block rounded-md bg-muted p-2 font-mono text-xs">finalEloChange = baseChange * marginOfVictoryMultiplier</code>
        <p><b>Base change (expected outcome).</b> A team&apos;s rating is the average ELO of its players. The same expectation gives the win chance shown above.</p>
        <code className="block rounded-md bg-muted p-2 font-mono text-xs">
          K_FACTOR = 32<br />
          expectedScore = 1 / (1 + 10^((avgOpponentRating - avgMyTeamRating) / 400))<br />
          baseChange = K_FACTOR * (actualScore - expectedScore)
        </code>
        <p><b>Margin of victory multiplier</b> (applied when the difference is 2 or more):</p>
        <code className="block rounded-md bg-muted p-2 font-mono text-xs">multiplier = 1 + ((scoreDifference - 2) / 9) ^ 2</code>
        <Table>
          <TableHeader>
            <TableRow><TableHead className="text-center">Score difference</TableHead><TableHead className="text-center">Multiplier</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.diff}><TableCell className="text-center">{r.diff}</TableCell><TableCell className="text-center">x{r.multiplier}</TableCell></TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </details>
  );
}

// ------------------------------------------------------------------ form

function NewMatchForm() {
  const { addMatch, refreshData, dataVersion } = useData();
  const [WIN_SCORE, setWinScore] = useState(DEFAULT_WIN_SCORE);
  useEffect(() => {
    fetch('/api/settings/public')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const n = Number(d?.matchTargetScore);
        if (Number.isInteger(n) && n > 0) setWinScore(n);
      })
      .catch(() => {});
  }, []);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const tournamentMatchId = searchParams.get('tournamentMatchId');
  const isTournamentMatch = !!tournamentMatchId;

  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const [lastPlayed, setLastPlayed] = useState<Map<string, number>>(new Map());
  const [isLoading, setIsLoading] = useState(true);

  const [slots, setSlots] = useState<Slots>(EMPTY_SLOTS);
  const [armed, setArmed] = useState<number | null>(null);
  const [team1Score, setTeam1Score] = useState(0);
  const [team2Score, setTeam2Score] = useState(0);
  const [quickWinner, setQuickWinner] = useState<1 | 2 | null>(null);
  const [query, setQuery] = useState('');
  const [showPicker, setShowPicker] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [celebration, setCelebration] = useState<MatchOutcome | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      try {
        const [playersRes, matchesRes] = await Promise.all([
          fetch('/api/stats/dashboard?period=all'),
          fetch('/api/matches'),
        ]);
        const players: Player[] = playersRes.ok ? await playersRes.json() : [];
        const matches: Match[] = matchesRes.ok ? await matchesRes.json() : [];
        const recent = new Map<string, number>();
        for (const m of matches) {
          const t = new Date(m.date).getTime();
          for (const id of m.players) if ((recent.get(id) ?? 0) < t) recent.set(id, t);
        }
        if (!cancelled) { setAllPlayers(Array.isArray(players) ? players : []); setLastPlayed(recent); }
      } catch (error) {
        console.error('Failed to load players for new match:', error);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [dataVersion]);

  // Prefill from the URL (tournament matches and "Use" in Fair teams).
  const playersById = useMemo(() => new Map(allPlayers.map((p) => [p.id, p])), [allPlayers]);

  // Applied once per URL, after the players are loaded, and only with known ids.
  const prefilledFrom = useRef<string | null>(null);
  useEffect(() => {
    const key = searchParams.toString();
    if (playersById.size === 0 || prefilledFrom.current === key) return;
    prefilledFrom.current = key;
    const ids = ['t1p1', 't1p2', 't2p1', 't2p2'].map((k) => searchParams.get(k));
    if (ids.every((id) => id && playersById.has(id))) {
      setSlots(ids as Slots);
      setShowPicker(false);
    }
  }, [searchParams, playersById]);

  /** Active players, most recently active first, then alphabetical. */
  const pickablePlayers = useMemo(() => {
    const list = allPlayers.filter((p) => p.status === 'active');
    return list.sort((a, b) => (lastPlayed.get(b.id) ?? 0) - (lastPlayed.get(a.id) ?? 0) || a.firstName.localeCompare(b.firstName));
  }, [allPlayers, lastPlayed]);

  const visiblePlayers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pickablePlayers;
    return pickablePlayers.filter((p) => `${p.firstName} ${p.lastName} ${p.nickname ?? ''} ${p.acronym}`.toLowerCase().includes(q));
  }, [pickablePlayers, query]);

  const filled = slots.every(Boolean);
  const slotPlayers = slots.map((id) => (id ? playersById.get(id) : undefined));
  const odds = filled && slotPlayers.every(Boolean)
    ? winProbability([slotPlayers[0]!.elo, slotPlayers[1]!.elo], [slotPlayers[2]!.elo, slotPlayers[3]!.elo])
    : null;
  const eloChanges = odds && !isTournamentMatch
    ? potentialEloChange([slotPlayers[0]!.elo, slotPlayers[1]!.elo], [slotPlayers[2]!.elo, slotPlayers[3]!.elo])
    : null;
  const error = validate(slots, team1Score, team2Score, WIN_SCORE)
    ?? (slotPlayers.some((p) => !p) ? 'Unknown player selected.' : null);

  // When the 4th player is picked, fold the picker away so the scores are in view.
  useEffect(() => {
    if (filled && !query) setShowPicker(false);
  }, [filled, query]);

  // ---- player / slot handling

  const assign = useCallback((playerId: string, slotIdx: number) => {
    setSlots((prev) => {
      const next = [...prev] as Slots;
      const from = next.indexOf(playerId);
      if (from >= 0) next[from] = next[slotIdx]; // swap if already placed
      next[slotIdx] = playerId;
      return next;
    });
  }, []);

  const tapPlayer = (playerId: string) => {
    if (isTournamentMatch) return;
    const at = slots.indexOf(playerId);
    if (at >= 0) {
      // Tap again to remove.
      setSlots((prev) => prev.map((s) => (s === playerId ? null : s)) as Slots);
      return;
    }
    if (armed !== null) {
      assign(playerId, armed);
      setArmed(null);
      return;
    }
    const empty = slots.indexOf(null);
    if (empty >= 0) assign(playerId, empty);
    else toast({ title: 'Teams are full', description: 'Tap a slot first to replace that player.' });
  };

  const tapSlot = (idx: number) => {
    if (isTournamentMatch) return;
    if (armed === null) { setArmed(idx); return; }
    if (armed === idx) { setArmed(null); return; }
    setSlots((prev) => {
      const next = [...prev] as Slots;
      [next[armed], next[idx]] = [next[idx], next[armed]];
      return next;
    });
    setArmed(null);
  };

  const swapSides = () => {
    setSlots(([a, b, c, d]) => [c, d, a, b]);
    setTeam1Score(team2Score);
    setTeam2Score(team1Score);
    setQuickWinner((w) => (w === 1 ? 2 : w === 2 ? 1 : null));
    setArmed(null);
  };

  const fairest = () => {
    const four = slots.map((id) => (id ? playersById.get(id) : undefined));
    if (!four.every(Boolean)) return;
    const [best] = rankBalancedSplits(four as Player[], 1);
    if (best) setSlots([best.team1[0].id, best.team1[1].id, best.team2[0].id, best.team2[1].id]);
    setArmed(null);
  };

  const clearAll = () => {
    setSlots(EMPTY_SLOTS);
    setArmed(null);
    setShowPicker(true);
  };

  const onDragStart = (e: React.DragEvent, payload: { playerId?: string; slot?: number }) => {
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'move';
  };
  const onDropSlot = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    if (isTournamentMatch) return;
    try {
      const data = JSON.parse(e.dataTransfer.getData(DRAG_MIME) || '{}') as { playerId?: string; slot?: number };
      if (typeof data.slot === 'number') {
        const from = data.slot;
        setSlots((prev) => {
          const next = [...prev] as Slots;
          [next[from], next[idx]] = [next[idx], next[from]];
          return next;
        });
      } else if (data.playerId) {
        assign(data.playerId, idx);
      }
    } catch { /* ignore foreign drops */ }
    setArmed(null);
  };

  // ---- scores

  const effectiveWinner: 1 | 2 | null = quickWinner
    ?? (team1Score >= WIN_SCORE && team1Score > team2Score ? 1 : team2Score >= WIN_SCORE && team2Score > team1Score ? 2 : null);

  const pickWinner = (team: 1 | 2) => {
    setQuickWinner(team);
    const [own, other, setOwn, setOther] = team === 1
      ? [team1Score, team2Score, setTeam1Score, setTeam2Score]
      : [team2Score, team1Score, setTeam2Score, setTeam1Score];
    const winning = Math.max(own, WIN_SCORE);
    setOwn(winning);
    if (other >= winning) setOther(0);
  };
  const pickLoserScore = (value: number) => {
    if (effectiveWinner === 1) { setTeam2Score(value); if (team1Score < WIN_SCORE) setTeam1Score(WIN_SCORE); }
    else if (effectiveWinner === 2) { setTeam1Score(value); if (team2Score < WIN_SCORE) setTeam2Score(WIN_SCORE); }
  };
  const loserScore = effectiveWinner === 1 ? team2Score : effectiveWinner === 2 ? team1Score : null;

  // ---- save

  const resetScores = () => { setTeam1Score(0); setTeam2Score(0); setQuickWinner(null); setShowErrors(false); };

  async function save() {
    if (error) { setShowErrors(true); return; }
    const [t1p1, t1p2, t2p1, t2p2] = slots as string[];
    setIsSaving(true);
    try {
      if (isTournamentMatch) {
        const res = await fetch(`/api/tournaments/matches/${tournamentMatchId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ team1Score, team2Score }),
        });
        if (!res.ok) throw new Error('Failed to update tournament match.');
        toast({ title: 'Tournament Match Saved!', description: 'The result has been recorded for the tournament.' });
        refreshData();
        router.push(`/tournaments/${searchParams.get('tournamentId')}`);
        return;
      }
      const saved = await addMatch({ team1: [t1p1, t1p2], team2: [t2p1, t2p2], team1Score, team2Score });
      if (!saved) throw new Error('Failed to save match.');
      refreshData();
      const outcome = saved.outcome;
      if (outcome && hasCelebration(outcome)) {
        setCelebration(outcome);
        return;
      }
      const hi = Math.max(team1Score, team2Score);
      const lo = Math.min(team1Score, team2Score);
      const upset = outcome?.events.find((e) => e.type === 'upset');
      toast({
        title: upset ? 'Upset! Match saved' : 'Match saved!',
        description: outcome
          ? `${outcome.winnerNames.join(' & ')} beat ${outcome.loserNames.join(' & ')} ${hi}–${lo}`
          : 'Stats have been updated.',
      });
      router.push('/history');
    } catch (e) {
      console.error(e);
      toast({ variant: 'destructive', title: 'Error', description: e instanceof Error ? e.message : 'Could not save the match.' });
    } finally {
      setIsSaving(false);
    }
  }

  if (isLoading && allPlayers.length === 0) return <FormSkeleton />;

  const selectedIds = new Set(slots.filter(Boolean) as string[]);
  const filledCount = selectedIds.size;
  const hint = isTournamentMatch
    ? null
    : armed !== null
      ? 'Tap another slot to swap, or a player to put there.'
      : filledCount < 4
        ? `Tap ${4 - filledCount} more player${4 - filledCount === 1 ? '' : 's'}. Blue first, then red.`
        : 'Tap two players to swap them, or drag them.';

  const renderSlot = (idx: number) => {
    const p = slotPlayers[idx];
    const team = SLOT_TEAM[idx];
    const isArmed = armed === idx;
    return (
      <button
        key={idx}
        type="button"
        onClick={() => tapSlot(idx)}
        draggable={!!p && !isTournamentMatch}
        onDragStart={(e) => onDragStart(e, { slot: idx })}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => onDropSlot(e, idx)}
        disabled={isTournamentMatch}
        aria-pressed={isArmed}
        aria-label={p ? `${team === 1 ? 'Blue' : 'Red'}: ${p.firstName} ${p.lastName}` : `Empty ${team === 1 ? 'blue' : 'red'} slot`}
        className={cn(
          'flex h-16 w-full min-w-0 items-center gap-2 rounded-lg border-2 px-2 text-left transition-colors disabled:opacity-100',
          team === 1 ? 'border-blue-500/30 bg-blue-500/5' : 'border-red-500/30 bg-red-500/5',
          !p && 'border-dashed',
          isArmed && (team === 1 ? 'border-blue-500 ring-2 ring-blue-500/50' : 'border-red-500 ring-2 ring-red-500/50'),
        )}
      >
        {p ? (
          <>
            <PlayerAvatar player={p} className="h-10 w-10 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{firstNameLabel(p, allPlayers)}</span>
              <span className="block text-xs tabular-nums text-muted-foreground">{Math.round(p.elo)}</span>
            </span>
          </>
        ) : (
          <span className="flex w-full items-center justify-center text-xs text-muted-foreground">
            <Users className="mr-1 h-4 w-4" /> {isArmed ? 'Pick a player' : 'Empty'}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-headline text-2xl font-bold">New Match</h1>
        {!isTournamentMatch && (
          <SuggestMatchupsDialog
            allPlayers={allPlayers}
            initialSelected={slots.filter(Boolean) as string[]}
            onUseSplit={(t1, t2) => { setSlots([t1[0], t1[1], t2[0], t2[1]]); setArmed(null); setShowPicker(false); }}
            trigger={<Button variant="outline" size="sm" className="h-10"><Scale className="mr-1 h-4 w-4" /> Fair teams</Button>}
          />
        )}
      </div>

      {isTournamentMatch && (
        <Alert className="border-primary/50">
          <Swords className="h-4 w-4" />
          <AlertTitle>Tournament Match</AlertTitle>
          <AlertDescription>You are recording an official tournament result. This match will NOT affect global ELO rankings.</AlertDescription>
        </Alert>
      )}

      {/* Teams */}
      <Card>
        <CardContent className="space-y-3 p-3 sm:p-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="min-w-0 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-blue-600 dark:text-blue-400">Blue</p>
              {renderSlot(0)}
              {renderSlot(1)}
            </div>
            <span className="pt-5 text-xs font-bold text-muted-foreground">VS</span>
            <div className="min-w-0 space-y-2">
              <p className="text-right text-xs font-bold uppercase tracking-wide text-red-600 dark:text-red-400">Red</p>
              {renderSlot(2)}
              {renderSlot(3)}
            </div>
          </div>

          {odds && <WinProbabilityBar team1={odds.team1} />}
          {eloChanges && (
            <div className="flex items-center justify-around rounded-md bg-muted/50 py-1.5">
              <EloDisplay title="Blue" win={eloChanges.team1.win} loss={eloChanges.team1.loss} colorClass="text-blue-600 dark:text-blue-400" />
              <div className="h-8 w-px bg-border" />
              <EloDisplay title="Red" win={eloChanges.team2.win} loss={eloChanges.team2.loss} colorClass="text-red-600 dark:text-red-400" />
            </div>
          )}

          {!isTournamentMatch && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button type="button" variant="outline" size="sm" className="h-10 px-2.5" onClick={swapSides} disabled={filledCount === 0}>
                <ArrowLeftRight className="mr-1 h-4 w-4" /> Swap<span className="hidden sm:inline">&nbsp;sides</span>
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-10 px-2.5" onClick={fairest} disabled={!filled}>
                <Scale className="mr-1 h-4 w-4" /> Fairest
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-10 px-2.5" onClick={clearAll} disabled={filledCount === 0} aria-label="Clear players">
                <X className="h-4 w-4 sm:mr-1" /><span className="sr-only sm:not-sr-only">Clear</span>
              </Button>
              {!showPicker && (
                <Button type="button" variant="ghost" size="sm" className="ml-auto h-10 px-2.5" onClick={() => setShowPicker(true)}>
                  <Users className="mr-1 h-4 w-4" /> Players
                </Button>
              )}
            </div>
          )}
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </CardContent>
      </Card>

      {/* Player picker */}
      {!isTournamentMatch && showPicker && (
        <Card>
          <CardContent className="space-y-3 p-3 sm:p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search players"
                className="h-11 pl-9 text-base"
                aria-label="Search players"
              />
            </div>
            <div className="grid grid-cols-4 gap-1 sm:grid-cols-6 lg:grid-cols-7">
              {visiblePlayers.map((p) => {
                const slot = slots.indexOf(p.id);
                const team = slot >= 0 ? SLOT_TEAM[slot] : null;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => tapPlayer(p.id)}
                    draggable
                    onDragStart={(e) => onDragStart(e, { playerId: p.id })}
                    aria-pressed={slot >= 0}
                    aria-label={`${p.firstName} ${p.lastName}`}
                    className={cn(
                      'relative flex min-h-[84px] flex-col items-center justify-center gap-1 rounded-lg p-1 transition-colors active:scale-95 motion-reduce:active:scale-100',
                      team === 1 && 'bg-blue-500/15 ring-2 ring-blue-500',
                      team === 2 && 'bg-red-500/15 ring-2 ring-red-500',
                      team === null && 'hover:bg-accent',
                    )}
                  >
                    <PlayerAvatar player={p} className="h-12 w-12" />
                    <span className="w-full truncate text-center text-xs font-medium">{firstNameLabel(p, allPlayers)}</span>
                    {team && (
                      <span className={cn('absolute right-1 top-1 rounded-full px-1.5 text-[10px] font-bold text-white', team === 1 ? 'bg-blue-500' : 'bg-red-500')}>
                        {team === 1 ? 'B' : 'R'}{(slot % 2) + 1}
                      </span>
                    )}
                  </button>
                );
              })}
              {visiblePlayers.length === 0 && (
                <p className="col-span-full p-4 text-center text-sm text-muted-foreground">No players found.</p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Scores */}
      <Card className={cn(!filled && 'opacity-60')}>
        <CardContent className="space-y-3 p-3 sm:p-4">
          <div className="grid grid-cols-2 gap-2">
            <ScoreStepper team={1} value={team1Score} onChange={(v) => { setTeam1Score(v); setQuickWinner(null); }} />
            <ScoreStepper team={2} value={team2Score} onChange={(v) => { setTeam2Score(v); setQuickWinner(null); }} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button" variant={effectiveWinner === 1 ? 'default' : 'outline'}
              className={cn('h-12', effectiveWinner === 1 && 'bg-blue-500 text-white hover:bg-blue-600')}
              onClick={() => pickWinner(1)}
            >
              Blue won {WIN_SCORE}
            </Button>
            <Button
              type="button" variant={effectiveWinner === 2 ? 'default' : 'outline'}
              className={cn('h-12', effectiveWinner === 2 && 'bg-red-500 text-white hover:bg-red-600')}
              onClick={() => pickWinner(2)}
            >
              Red won {WIN_SCORE}
            </Button>
          </div>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">
              {effectiveWinner ? `${effectiveWinner === 1 ? 'Red' : 'Blue'} scored` : 'Pick the winner, then the other score'}
            </p>
            <div className="grid grid-cols-6 gap-1.5">
              {Array.from({ length: WIN_SCORE }, (_, v) => (
                <Button
                  key={v} type="button" variant={loserScore === v ? 'default' : 'secondary'}
                  className="h-11 px-0 text-base font-semibold tabular-nums"
                  disabled={!effectiveWinner}
                  onClick={() => pickLoserScore(v)}
                >
                  {v}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Save bar: sticks above the mobile footer nav */}
      <div className="sticky bottom-16 z-10 -mx-1 rounded-xl bg-background/95 p-1 backdrop-blur-sm md:bottom-2">
        {showErrors && error && <p className="mb-1 text-center text-sm font-medium text-destructive">{error}</p>}
        <Button type="button" size="lg" className="h-14 w-full text-lg" onClick={save} disabled={isSaving}>
          {isSaving ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : null}
          {filled && !error
            ? `Save ${Math.max(team1Score, team2Score)}–${Math.min(team1Score, team2Score)} for ${team1Score > team2Score ? 'Blue' : 'Red'}`
            : 'Save Match'}
        </Button>
      </div>

      {!isTournamentMatch && <EloBreakdown />}

      {celebration && (
        <MatchCelebration
          outcome={celebration}
          onDone={() => { setCelebration(null); router.push('/history'); }}
          onRematch={() => { setCelebration(null); resetScores(); }}
        />
      )}
    </div>
  );
}

export default function NewMatchPage() {
  return (
    <div className="container mx-auto p-3 md:p-6">
      <Suspense fallback={<FormSkeleton />}>
        <NewMatchForm />
      </Suspense>
    </div>
  );
}

function FormSkeleton() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-44 w-full" />
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
        {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-20 w-full" />)}
      </div>
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
