'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { adminFetch, formatDateTime } from './api';

interface Entry { id: string; at: string; action: string; summary: string; details: unknown; ip: string | null }

export default function AuditPanel({ onError, version }: { onError: (e: unknown) => void; version: number }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);

  useEffect(() => {
    adminFetch<{ entries: Entry[] }>('/api/admin/audit?limit=100').then(d => setEntries(d.entries)).catch(onError);
  }, [onError, version]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Audit log</CardTitle>
        <CardDescription>The latest 100 admin actions.</CardDescription>
      </CardHeader>
      <CardContent>
        {!entries ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">No admin actions recorded yet.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {entries.map(e => (
              <li key={e.id} className="p-3 text-sm space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{e.action}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(e.at)}{e.ip ? ` · ${e.ip}` : ''}
                  </span>
                </div>
                <p>{e.summary}</p>
                {e.details != null && (
                  <details>
                    <summary className="text-xs cursor-pointer text-muted-foreground">Details</summary>
                    <pre className="mt-1 overflow-x-auto rounded bg-muted p-2 text-xs">{JSON.stringify(e.details, null, 2)}</pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
