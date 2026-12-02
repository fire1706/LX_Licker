'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, UploadCloud, History, Loader2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useData } from '@/context/DataContext';
import { adminFetch, formatAge, formatBytes, formatDateTime } from './api';

interface Snapshot { name: string; kind: 'latest' | 'daily' | 'pre-restore'; location: 'backup' | 'local'; date: string | null; modifiedAt: string; size: number }
interface Status {
  backupDir: string | null;
  backupDirCheck: { configured: boolean; reachable: boolean; error: string | null; lastBackupError: string | null };
  dbPath: string;
  dbSize: number | null;
  lastBackupAt: string | null;
  lastBackupAgeSeconds: number | null;
  snapshots: Snapshot[];
}

const KIND_LABEL: Record<Snapshot['kind'], string> = { latest: 'latest', daily: 'daily', 'pre-restore': 'before restore' };

export default function BackupsPanel({ onError, onChanged }: { onError: (e: unknown) => void; onChanged: () => void }) {
  const { toast } = useToast();
  const { refreshData } = useData();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [target, setTarget] = useState<Snapshot | null>(null);
  const [typed, setTyped] = useState('');

  const load = useCallback(() => {
    adminFetch<Status>('/api/admin/backups').then(setStatus).catch(onError);
  }, [onError]);
  useEffect(load, [load]);

  const backup = async () => {
    setBusy('backup');
    try {
      const d = await adminFetch<{ status: Status; target: string }>('/api/admin/backups', { method: 'POST', json: { action: 'backup' } });
      setStatus(d.status);
      toast({ title: 'Backup written', description: d.target });
      onChanged();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    if (!target) return;
    setBusy('restore');
    try {
      const d = await adminFetch<{ status: Status; result: { players: number; matches: number; safetyCopy: string } }>(
        '/api/admin/backups',
        { method: 'POST', json: { action: 'restore', name: target.name, confirm: true } }
      );
      setStatus(d.status);
      toast({
        title: 'Database restored',
        description: `${d.result.players} players, ${d.result.matches} matches. Previous data saved to ${d.result.safetyCopy}`,
      });
      setTarget(null);
      refreshData();
      onChanged();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(null);
      setTyped('');
    }
  };

  if (!status) return <Loader2 className="w-6 h-6 animate-spin" />;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Backups &amp; restore</CardTitle>
        <CardDescription>
          A copy is written to the backup folder about 30 seconds after every change, plus one snapshot per day
          (last 30 kept).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {status.backupDirCheck.configured && !status.backupDirCheck.reachable && (
          <div role="alert" className="flex gap-3 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0 text-destructive" />
            <div>
              <p className="font-medium text-destructive">Backup folder unreachable – no backups are being made</p>
              <p>{status.backupDirCheck.error}</p>
              <p className="text-muted-foreground">
                Make sure Google Drive for desktop is running and signed in on this PC. If the app runs as a Windows
                service, it may not see the Drive letter (see README, &quot;Run as a Windows service&quot;).
              </p>
            </div>
          </div>
        )}
        {status.backupDirCheck.reachable && status.backupDirCheck.lastBackupError && (
          <div role="alert" className="flex gap-3 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0 text-destructive" />
            <div>
              <p className="font-medium text-destructive">The last backup attempt failed</p>
              <p className="break-all">{status.backupDirCheck.lastBackupError}</p>
            </div>
          </div>
        )}
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
          <dt className="text-muted-foreground">Live database</dt>
          <dd className="break-all">{status.dbPath} ({formatBytes(status.dbSize)})</dd>
          <dt className="text-muted-foreground">Backup folder</dt>
          <dd className="break-all">{status.backupDir ?? <span className="text-destructive">not configured (set BACKUP_DIR)</span>}</dd>
          <dt className="text-muted-foreground">Last backup</dt>
          <dd>{status.lastBackupAt ? `${formatDateTime(status.lastBackupAt)} (${formatAge(status.lastBackupAgeSeconds)})` : 'never'}</dd>
        </dl>
        <Button onClick={backup} disabled={!status.backupDirCheck.reachable || !!busy}>
          {busy === 'backup' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <UploadCloud className="w-4 h-4 mr-2" />}
          Back up now
        </Button>

        <div>
          <h3 className="flex items-center gap-2 mb-2 font-medium"><History className="w-4 h-4" /> Snapshots</h3>
          {status.snapshots.length === 0 ? (
            <p className="text-sm text-muted-foreground">No snapshots yet.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {status.snapshots.map(s => (
                <li key={s.name} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium break-all">{s.date ?? s.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {s.name} · {formatDateTime(s.modifiedAt)} · {formatBytes(s.size)}
                    </p>
                  </div>
                  <Badge variant="secondary">{KIND_LABEL[s.kind]}{s.location === 'local' ? ' (this PC)' : ''}</Badge>
                  <Button variant="outline" size="sm" disabled={!!busy} onClick={() => { setTyped(''); setTarget(s); }}>
                    <RotateCcw className="w-4 h-4 mr-2" /> Restore…
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <AlertDialog open={!!target} onOpenChange={o => { if (!o && busy !== 'restore') setTarget(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Restore {target?.date ?? target?.name}?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2">
                  <p>
                    All players, matches and tournaments are replaced by the snapshot from{' '}
                    <strong>{target && formatDateTime(target.modifiedAt)}</strong>. Anything entered after that is lost.
                  </p>
                  <p>
                    The current database is first saved as <code>pre-restore-…db</code> next to the live database (and in
                    the backup folder), so you can undo this by restoring that copy. Settings and the audit log are kept.
                  </p>
                  <p>Type <strong>RESTORE</strong> to confirm.</p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Input value={typed} onChange={e => setTyped(e.target.value)} placeholder="RESTORE" autoFocus />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy === 'restore'}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={typed !== 'RESTORE' || busy === 'restore'}
                onClick={e => { e.preventDefault(); restore(); }}
              >
                {busy === 'restore' && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Restore
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
