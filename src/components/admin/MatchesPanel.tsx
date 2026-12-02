'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useData } from '@/context/DataContext';
import { adminFetch, formatDateTime } from './api';
import PlayerAvatar, { AvatarPlayer } from '@/components/PlayerAvatar';

function TeamStack({ ids, players }: { ids?: string[]; players: Map<string, AvatarPlayer> }) {
  const members = (ids ?? []).map(id => players.get(id)).filter((p): p is AvatarPlayer => !!p);
  if (members.length === 0) return null;
  return (
    <div className="flex shrink-0 -space-x-2">
      {members.map(p => <PlayerAvatar key={p.id} player={p} className="h-7 w-7" />)}
    </div>
  );
}

interface MatchRow { id: string; date: string; team1: string[]; team2: string[]; team1Ids?: string[]; team2Ids?: string[]; team1Score: number; team2Score: number }

const describe = (m: MatchRow) => `${m.team1.join(' & ')}  ${m.team1Score} – ${m.team2Score}  ${m.team2.join(' & ')}`;

export default function MatchesPanel({ onError, onChanged }: { onError: (e: unknown) => void; onChanged: () => void }) {
  const { toast } = useToast();
  const { refreshData } = useData();
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<MatchRow[] | null>(null);
  const [target, setTarget] = useState<MatchRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [players, setPlayers] = useState<Map<string, AvatarPlayer>>(new Map());

  useEffect(() => {
    fetch('/api/players', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : []))
      .then((list: AvatarPlayer[]) => setPlayers(new Map((Array.isArray(list) ? list : []).map(p => [p.id, p]))))
      .catch(() => {});
  }, []);

  const load = useCallback((q: string) => {
    adminFetch<{ matches: MatchRow[] }>(`/api/admin/matches?limit=50&q=${encodeURIComponent(q)}`)
      .then(d => setMatches(d.matches))
      .catch(onError);
  }, [onError]);

  useEffect(() => {
    const t = setTimeout(() => load(query), 250);
    return () => clearTimeout(t);
  }, [query, load]);

  const remove = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await adminFetch('/api/admin/matches', { method: 'DELETE', json: { id: target.id } });
      toast({ title: 'Match deleted', description: describe(target) });
      setTarget(null);
      load(query);
      refreshData();
      onChanged();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Delete matches</CardTitle>
        <CardDescription>The 50 most recent matches, or search by player name or date (e.g. 2026-11).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="relative max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search…" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        {!matches ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : matches.length === 0 ? (
          <p className="text-sm text-muted-foreground">No matches found.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {matches.map(m => (
              <li key={m.id} className="flex items-center gap-3 p-3 text-sm">
                <div className="hidden sm:flex items-center gap-1">
                  <TeamStack ids={m.team1Ids} players={players} />
                  <span className="text-xs text-muted-foreground">vs</span>
                  <TeamStack ids={m.team2Ids} players={players} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="truncate font-medium">{describe(m)}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(m.date)}</p>
                </div>
                <Button variant="ghost" size="icon" className="shrink-0" aria-label="Delete match" onClick={() => setTarget(m)}>
                  <Trash2 className="w-4 h-4 text-destructive" />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <AlertDialog open={!!target} onOpenChange={o => !o && setTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this match?</AlertDialogTitle>
              <AlertDialogDescription>
                {target && (
                  <>
                    <strong>{describe(target)}</strong> on {formatDateTime(target.date)}. Stats and Elo are recalculated
                    without it. This cannot be undone (except by restoring a backup).
                  </>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={busy}
                onClick={e => { e.preventDefault(); remove(); }}
              >
                {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
