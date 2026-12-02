'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Player } from '@/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import EloHistoryChart from '@/components/stats/EloHistoryChart';
import SeasonsPanel from '@/components/stats/SeasonsPanel';
import DuosPanel from '@/components/stats/DuosPanel';
import RecordsPanel from '@/components/stats/RecordsPanel';
import ActivityPanel from '@/components/stats/ActivityPanel';
import { PlayerMap, SeasonsResponse, useJson } from '@/components/stats/shared';

const TABS = [
  { id: 'elo', label: 'ELO' },
  { id: 'seasons', label: 'Seasons' },
  { id: 'duos', label: 'Duos' },
  { id: 'records', label: 'Records' },
  { id: 'activity', label: 'Activity' },
];

function StatsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = TABS.some(t => t.id === searchParams.get('tab')) ? searchParams.get('tab')! : 'elo';
  const [tab, setTab] = useState(initialTab);

  const { data: playersData } = useJson<Player[]>('/api/stats/dashboard?period=all');
  const { data: seasons } = useJson<SeasonsResponse>('/api/stats/seasons');
  const players: PlayerMap = useMemo(() => new Map((playersData ?? []).map(p => [p.id, p])), [playersData]);

  useEffect(() => {
    const current = searchParams.get('tab') ?? 'elo';
    if (current !== tab) router.replace(tab === 'elo' ? '/stats' : `/stats?tab=${tab}`, { scroll: false });
  }, [tab, router, searchParams]);

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-4">
      <h1 className="text-2xl font-bold font-headline">Insights</h1>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-11 w-full justify-between sm:w-auto sm:justify-center">
          {TABS.map(t => <TabsTrigger key={t.id} value={t.id} className="min-h-9 flex-1 px-1.5 text-xs sm:flex-none sm:px-4 sm:text-sm">{t.label}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="elo" className="mt-4">
          <EloHistoryChart players={players} currentSeason={seasons?.season} />
        </TabsContent>
        <TabsContent value="seasons" className="mt-4">
          <SeasonsPanel players={players} initial={seasons} />
        </TabsContent>
        <TabsContent value="duos" className="mt-4">
          <DuosPanel players={players} seasons={seasons?.seasons ?? []} />
        </TabsContent>
        <TabsContent value="records" className="mt-4">
          <RecordsPanel players={players} />
        </TabsContent>
        <TabsContent value="activity" className="mt-4">
          <ActivityPanel players={players} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function StatsPage() {
  // useSearchParams needs a Suspense boundary for the static build.
  return (
    <Suspense>
      <StatsPageInner />
    </Suspense>
  );
}
