'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Lock, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import ExportMenu from '@/components/ExportMenu';
import SettingsPanel from '@/components/admin/SettingsPanel';
import MergePanel from '@/components/admin/MergePanel';
import MatchesPanel from '@/components/admin/MatchesPanel';
import BackupsPanel from '@/components/admin/BackupsPanel';
import AuditPanel from '@/components/admin/AuditPanel';
import { AdminLockedError } from '@/components/admin/api';

type AuthState = { configured: boolean; isAdmin: boolean } | null;

export default function AdminPage() {
  const { toast } = useToast();
  const [auth, setAuth] = useState<AuthState>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [auditVersion, setAuditVersion] = useState(0);

  const refreshAuth = useCallback(() => {
    fetch('/api/admin', { cache: 'no-store' })
      .then(r => r.json())
      .then(setAuth)
      .catch(() => setAuth({ configured: false, isAdmin: false }));
  }, []);
  useEffect(refreshAuth, [refreshAuth]);

  const onError = useCallback((e: unknown) => {
    if (e instanceof AdminLockedError) {
      setAuth(a => (a ? { ...a, isAdmin: false } : a));
      setError(e.message);
      return;
    }
    toast({ variant: 'destructive', title: 'Error', description: e instanceof Error ? e.message : String(e) });
  }, [toast]);

  const onChanged = useCallback(() => setAuditVersion(v => v + 1), []);

  const unlock = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not unlock');
        return;
      }
      setPassword('');
      refreshAuth();
    } finally {
      setBusy(false);
    }
  };

  const lock = async () => {
    await fetch('/api/admin', { method: 'DELETE' });
    refreshAuth();
  };

  if (!auth) {
    return <div className="p-6"><Loader2 className="w-6 h-6 animate-spin" /></div>;
  }

  if (!auth.isAdmin) {
    return (
      <div className="container max-w-md p-4 mx-auto md:p-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Lock className="w-5 h-5" /> Admin</CardTitle>
            <CardDescription>
              {auth.configured
                ? 'Enter the admin password to manage settings, players, matches and backups.'
                : 'No admin password is set on the server. Add ADMIN_PASSWORD to .env.local and restart the app.'}
            </CardDescription>
          </CardHeader>
          {auth.configured && (
            <CardContent>
              <form onSubmit={unlock} className="space-y-3">
                <div className="grid gap-2">
                  <Label htmlFor="admin-pw">Admin password</Label>
                  <Input id="admin-pw" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
                </div>
                {error && <p className="text-sm text-destructive">{error}</p>}
                <Button type="submit" disabled={!password || busy}>
                  {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Unlock
                </Button>
              </form>
            </CardContent>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="container p-4 mx-auto md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-2xl font-bold font-headline">
          <ShieldCheck className="w-6 h-6 text-primary" /> Admin
        </h1>
        <div className="flex gap-2">
          <ExportMenu />
          <Button variant="outline" size="sm" onClick={lock}><Lock className="w-4 h-4 mr-2" /> Lock</Button>
        </div>
      </div>
      <Tabs defaultValue="settings">
        <TabsList className="flex flex-wrap h-auto">
          <TabsTrigger value="settings">Settings</TabsTrigger>
          <TabsTrigger value="players">Merge players</TabsTrigger>
          <TabsTrigger value="matches">Matches</TabsTrigger>
          <TabsTrigger value="backups">Backups</TabsTrigger>
          <TabsTrigger value="audit">Audit log</TabsTrigger>
        </TabsList>
        <TabsContent value="settings"><SettingsPanel onError={onError} /></TabsContent>
        <TabsContent value="players"><MergePanel onError={onError} onChanged={onChanged} /></TabsContent>
        <TabsContent value="matches"><MatchesPanel onError={onError} onChanged={onChanged} /></TabsContent>
        <TabsContent value="backups"><BackupsPanel onError={onError} onChanged={onChanged} /></TabsContent>
        <TabsContent value="audit"><AuditPanel onError={onError} version={auditVersion} /></TabsContent>
      </Tabs>
    </div>
  );
}
