'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2, Printer, Trophy, WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TOURNAMENT_TYPE_LABELS } from '@/lib/tournamentViews';
import { useAutoRefresh } from '@/hooks/use-auto-refresh';
import { TournamentBoard, TournamentDetailData } from '@/components/tournament/BracketViews';
import type { Player } from '@/types';
import '@/components/tournament/tv-print.css';

/**
 * Full-screen tournament board for a TV (dark, auto-refreshing) and for
 * printing (`?print=1`: light theme, opens the print dialog, A4 landscape).
 */
export default function TournamentTvPage() {
  const params = useParams();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const [printMode, setPrintMode] = useState<boolean | null>(null);

  useEffect(() => {
    setPrintMode(new URLSearchParams(window.location.search).get('print') === '1');
  }, []);

  const live = printMode === false;
  const tournament = useAutoRefresh<TournamentDetailData>(printMode === null ? null : `/api/tournaments/${id}`, 30_000, live);
  const players = useAutoRefresh<Player[]>(printMode === null ? null : '/api/players', 5 * 60_000, live);

  const t = tournament.data;
  const ready = !!t && !!players.data;

  useEffect(() => {
    if (!printMode || !ready) return;
    const handle = setTimeout(() => window.print(), 400);
    return () => clearTimeout(handle);
  }, [printMode, ready]);

  return (
    <div className={cn('tv-root h-screen w-screen overflow-hidden bg-background text-foreground flex flex-col p-[2vh] gap-[1.5vh]', printMode ? 'tv-light' : 'dark')}>
      {!ready ? (
        <div className="flex-1 flex items-center justify-center">
          {tournament.offline ? <WifiOff className="w-16 h-16 text-muted-foreground" /> : <Loader2 className="w-16 h-16 animate-spin text-muted-foreground" />}
        </div>
      ) : (
        <>
          <header className="flex items-center justify-between gap-6 shrink-0">
            <div className="min-w-0">
              <h1 className="font-headline font-bold leading-tight truncate" style={{ fontSize: 'min(4.2vh, 3vw)' }}>{t.name}</h1>
              <p className="text-muted-foreground" style={{ fontSize: 'min(2vh, 1.6vw)' }}>
                {TOURNAMENT_TYPE_LABELS[t.type] ?? t.type} · {t.teams.length} teams
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              {t.status === 'completed' && t.winner && (
                <div className="flex items-center gap-2 rounded-lg bg-primary/15 text-primary px-4 py-2 font-bold" style={{ fontSize: 'min(3vh, 2vw)' }}>
                  <Trophy className="w-[1.2em] h-[1.2em]" /> {t.winner}
                </div>
              )}
              {tournament.offline && (
                <span className="tv-no-print flex items-center gap-1 text-sm text-muted-foreground"><WifiOff className="w-4 h-4" /> reconnecting…</span>
              )}
              <div className="tv-no-print flex gap-2 opacity-30 hover:opacity-100 transition-opacity">
                <button
                  onClick={() => window.print()}
                  className="rounded-md border border-border p-2 hover:bg-accent"
                  aria-label="Print"
                >
                  <Printer className="w-5 h-5" />
                </button>
                <Link href={`/tournaments/${id}`} className="rounded-md border border-border p-2 hover:bg-accent" aria-label="Back to tournament">
                  <ArrowLeft className="w-5 h-5" />
                </Link>
              </div>
            </div>
          </header>
          <main className="tv-fit flex-1 min-h-0">
            <TournamentBoard tournament={t} players={players.data!} />
          </main>
        </>
      )}
    </div>
  );
}
