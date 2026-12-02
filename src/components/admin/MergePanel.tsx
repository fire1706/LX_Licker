'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, GitMerge, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useData } from '@/context/DataContext';
import { adminFetch } from './api';
import { PlayerOption as PlayerOptionLabel } from '@/components/PlayerAvatar';

interface PlayerOption { id: string; firstName: string; lastName: string; acronym: string; status: string; imageUrl?: string }
interface Preview {
  keep: { id: string; name: string };
  duplicate: { id: string; name: string };
  changes: { table: string; column: string; rows: number }[];
  achievementsMoved: number;
  achievementsDropped: number;
  tournamentsJsonUpdated: number;
  conflicts: string[];
  canMerge: boolean;
}

const TABLE_LABELS: Record<string, string> = {
  matches: 'Matches',
  tournament_teams: 'Tournament teams',
  tournament_matches: 'Tournament matches',
};

export default function MergePanel({ onError, onChanged }: { onError: (e: unknown) => void; onChanged: () => void }) {
  const { toast } = useToast();
  const { refreshData } = useData();
  const [players, setPlayers] = useState<PlayerOption[]>([]);
  const [dupId, setDupId] = useState('');
  const [keepId, setKeepId] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const loadPlayers = useCallback(() => {
    fetch('/api/players', { cache: 'no-store' })
      .then(r => r.json())
      .then((d: PlayerOption[]) => setPlayers(Array.isArray(d) ? d : []))
      .catch(onError);
  }, [onError]);
  useEffect(loadPlayers, [loadPlayers]);

  useEffect(() => {
    setPreview(null);
    if (!dupId || !keepId || dupId === keepId) return;
    let cancelled = false;
    setBusy(true);
    adminFetch<{ preview: Preview }>('/api/admin/merge', { method: 'POST', json: { keepId, duplicateId: dupId } })
      .then(d => { if (!cancelled) setPreview(d.preview); })
      .catch(onError)
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [dupId, keepId, onError]);

  const merge = async () => {
    setBusy(true);
    try {
      const d = await adminFetch<{ result: Preview }>('/api/admin/merge', {
        method: 'POST',
        json: { keepId, duplicateId: dupId, confirm: true },
      });
      toast({ title: 'Players merged', description: `${d.result.duplicate.name} → ${d.result.keep.name}` });
      setDupId('');
      setPreview(null);
      loadPlayers();
      refreshData();
      onChanged();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
      setConfirmOpen(false);
    }
  };

  const label = (p: PlayerOption) => `${p.firstName} ${p.lastName} (${p.acronym})${p.status === 'retired' ? ' – retired' : ''}`;
  const totalRows = preview ? preview.changes.reduce((n, c) => n + c.rows, 0) : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Merge duplicate players</CardTitle>
        <CardDescription>
          Moves all matches, tournament entries and achievements of the duplicate to the player you keep, then deletes
          the duplicate. Not possible when both played in the same match.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label>Duplicate (will be deleted)</Label>
            <Select value={dupId} onValueChange={setDupId}>
              <SelectTrigger><SelectValue placeholder="Choose duplicate…" /></SelectTrigger>
              <SelectContent>
                {players.map(p => <SelectItem key={p.id} value={p.id}><PlayerOptionLabel player={p}>{label(p)}</PlayerOptionLabel></SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Keep</Label>
            <Select value={keepId} onValueChange={setKeepId}>
              <SelectTrigger><SelectValue placeholder="Choose player to keep…" /></SelectTrigger>
              <SelectContent>
                {players.filter(p => p.id !== dupId).map(p => <SelectItem key={p.id} value={p.id}><PlayerOptionLabel player={p}>{label(p)}</PlayerOptionLabel></SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        {busy && !preview && <Loader2 className="w-5 h-5 animate-spin" />}

        {preview && (
          <div className="rounded-md border p-4 space-y-2 text-sm">
            <p className="font-medium">Preview</p>
            <ul className="list-disc pl-5 space-y-1">
              {preview.changes.length === 0 && <li>No matches or tournament entries to move.</li>}
              {preview.changes.map(c => (
                <li key={`${c.table}.${c.column}`}>
                  {TABLE_LABELS[c.table] ?? c.table} – <code>{c.column}</code>: {c.rows} row(s) reassigned
                </li>
              ))}
              <li>
                Achievements: {preview.achievementsMoved} moved
                {preview.achievementsDropped > 0 && `, ${preview.achievementsDropped} already owned (earliest date kept)`}
              </li>
              {preview.tournamentsJsonUpdated > 0 && <li>Tournament standings/brackets updated: {preview.tournamentsJsonUpdated}</li>}
              <li><strong>{preview.duplicate.name}</strong> will be deleted.</li>
            </ul>
            {preview.conflicts.length > 0 && (
              <div className="flex gap-2 text-destructive">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>{preview.conflicts.map(c => <p key={c}>{c}</p>)}</div>
              </div>
            )}
          </div>
        )}

        <Button variant="destructive" disabled={!preview?.canMerge || busy} onClick={() => setConfirmOpen(true)}>
          <GitMerge className="w-4 h-4 mr-2" /> Merge…
        </Button>

        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Merge players?</AlertDialogTitle>
              <AlertDialogDescription>
                {preview && (
                  <>
                    {totalRows} row(s) will move from <strong>{preview.duplicate.name}</strong> to{' '}
                    <strong>{preview.keep.name}</strong>, and {preview.duplicate.name} will be deleted. This cannot be
                    undone (except by restoring a backup).
                  </>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={busy}
                onClick={e => { e.preventDefault(); merge(); }}
              >
                {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Merge
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
