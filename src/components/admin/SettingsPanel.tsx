'use client';

import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { adminFetch } from './api';

interface SettingRow {
  key: string;
  label: string;
  description: string;
  type: 'number' | 'text' | 'url' | 'select' | 'time';
  defaultValue: string;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  secret?: boolean;
  saved: string;
  envValue: string;
  effective: string;
  source: 'admin' | 'env' | 'default';
}

const INHERIT = '__inherit__';

export default function SettingsPanel({ onError }: { onError: (e: unknown) => void }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<SettingRow[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const apply = (settings: SettingRow[]) => {
    setRows(settings);
    setDraft(Object.fromEntries(settings.map(s => [s.key, s.saved])));
  };

  useEffect(() => {
    adminFetch<{ settings: SettingRow[] }>('/api/admin/settings').then(d => apply(d.settings)).catch(onError);
  }, [onError]);

  const dirty = rows?.some(r => (draft[r.key] ?? '') !== r.saved) ?? false;

  const save = async () => {
    if (!rows) return;
    setSaving(true);
    try {
      const values = Object.fromEntries(rows.filter(r => (draft[r.key] ?? '') !== r.saved).map(r => [r.key, draft[r.key] ?? '']));
      const d = await adminFetch<{ settings: SettingRow[]; changed: number }>('/api/admin/settings', { method: 'PUT', json: { values } });
      apply(d.settings);
      toast({ title: 'Settings saved', description: `${d.changed} setting(s) changed.` });
    } catch (e) {
      onError(e);
    } finally {
      setSaving(false);
    }
  };

  if (!rows) return <Loader2 className="w-6 h-6 animate-spin" />;

  const fallbackText = (r: SettingRow) =>
    r.envValue ? `.env: ${r.secret ? '(set)' : r.envValue}` : `default: ${r.defaultValue || '(empty)'}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Settings</CardTitle>
        <CardDescription>
          Saved values override the matching variable in <code>.env.local</code>. Leave a field empty to use the
          .env value or the built-in default.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {rows.map(r => (
          <div key={r.key} className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor={`setting-${r.key}`}>{r.label}</Label>
              <Badge variant={r.source === 'admin' ? 'default' : 'secondary'}>
                {r.source === 'admin' ? 'saved here' : r.source === 'env' ? 'from .env' : 'default'}
              </Badge>
              <code className="text-xs text-muted-foreground">{r.key}</code>
            </div>
            {r.type === 'select' ? (
              <Select
                value={draft[r.key] ? draft[r.key] : INHERIT}
                onValueChange={v => setDraft(d => ({ ...d, [r.key]: v === INHERIT ? '' : v }))}
              >
                <SelectTrigger id={`setting-${r.key}`} className="max-w-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={INHERIT}>Use {fallbackText(r)}</SelectItem>
                  {r.options?.map(o => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id={`setting-${r.key}`}
                className="max-w-xl"
                type={r.type === 'number' ? 'number' : r.type === 'time' ? 'time' : 'text'}
                min={r.min}
                max={r.max}
                placeholder={fallbackText(r)}
                value={draft[r.key] ?? ''}
                onChange={e => setDraft(d => ({ ...d, [r.key]: e.target.value }))}
              />
            )}
            <p className="text-xs text-muted-foreground">
              {r.description} Current value:{' '}
              <span className="font-medium text-foreground">
                {r.secret && r.effective ? `${r.effective.slice(0, 30)}…` : r.effective || '(empty)'}
              </span>
            </p>
          </div>
        ))}
        <Button onClick={save} disabled={!dirty || saving}>
          {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
          Save settings
        </Button>
      </CardContent>
    </Card>
  );
}
