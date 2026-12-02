'use client';

import { useEffect, useState } from 'react';
import { Crown, Download, Loader2, Share2 } from 'lucide-react';
import type { Player } from '@/types';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { ProfileCardData, canvasToPngBlob, cardFileName, renderProfileCard } from '@/lib/profileCard';

interface AchievementDef {
  id: string;
  name: string;
  xp: number;
  Icon: React.ComponentType<{ className?: string }>;
}

interface Props {
  player: Player;
  achievementDefs: Record<string, AchievementDef> | null;
  rank?: number | null;
  totalPlayers?: number;
}

/** SVG markup of a lucide icon; react-dom/server is loaded only when a card is made. */
async function iconRenderer() {
  const { renderToStaticMarkup } = await import('react-dom/server');
  return (Icon: React.ComponentType<Record<string, unknown>>) =>
    renderToStaticMarkup(<Icon width={56} height={56} strokeWidth={2} />);
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** "Share" button: renders a PNG profile card, then shares it (Web Share API) or downloads it. */
export default function SharePlayerCardDialog({ player, achievementDefs, rank, totalPlayers }: Props) {
  const [open, setOpen] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canShareFiles, setCanShareFiles] = useState(false);

  const fileName = cardFileName(player);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBlob(null);
    setError(null);

    const defs = Object.values(achievementDefs ?? {});
    const owned = player.achievements
      .map(a => defs.find(d => d.id === a.id))
      .filter((d): d is AchievementDef => !!d)
      .sort((a, b) => b.xp - a.xp)
      .slice(0, 3);

    const build = async () => {
    const iconMarkup = await iconRenderer();
    const data: ProfileCardData = {
      id: player.id,
      firstName: player.firstName,
      lastName: player.lastName,
      nickname: player.nickname || undefined,
      acronym: player.acronym,
      imageUrl: player.imageUrl || undefined,
      elo: player.elo,
      highestElo: player.highestElo,
      level: player.level,
      wins: player.wins,
      losses: player.losses,
      goalsFor: player.goalsFor,
      goalsAgainst: player.goalsAgainst,
      rank,
      totalPlayers,
      seasonTitles: player.seasonTitles,
      achievements: owned.map(d => ({ name: d.name, xp: d.xp, iconSvg: iconMarkup(d.Icon as never) })),
      crownSvg: iconMarkup(Crown as never),
    };

    return renderProfileCard(data, getComputedStyle(document.body).fontFamily);
    };

    build()
      .then(canvasToPngBlob)
      .then(b => {
        if (cancelled) return;
        setBlob(b);
        const file = new File([b], fileName, { type: 'image/png' });
        setCanShareFiles(typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] }));
      })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not create the card'); });
    return () => { cancelled = true; };
  }, [open, player, achievementDefs, rank, totalPlayers, fileName]);

  useEffect(() => {
    if (!blob) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  const share = async () => {
    if (!blob) return;
    const file = new File([blob], fileName, { type: 'image/png' });
    try {
      await navigator.share({ files: [file], title: `${player.firstName} ${player.lastName} – LX Kicker` });
    } catch (e) {
      // AbortError = the user closed the share sheet; anything else: fall back to a download.
      if (!(e instanceof DOMException && e.name === 'AbortError')) download(blob, fileName);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Share2 className="w-4 h-4" /> Share
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Share profile card</DialogTitle>
          <DialogDescription>An image of {player.nickname || player.firstName}&apos;s stats, made on this device.</DialogDescription>
        </DialogHeader>

        <div className="mx-auto w-full max-w-[320px] overflow-hidden rounded-xl border bg-muted aspect-[4/5]">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt={`Profile card of ${player.firstName} ${player.lastName}`} className="h-full w-full object-contain" />
          ) : error ? (
            <p className="flex h-full items-center justify-center p-4 text-center text-sm text-destructive">{error}</p>
          ) : (
            <div className="flex h-full items-center justify-center text-muted-foreground"><Loader2 className="h-8 w-8 animate-spin" /></div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant={canShareFiles ? 'outline' : 'default'} disabled={!blob} onClick={() => blob && download(blob, fileName)}>
            <Download className="w-4 h-4" /> Download PNG
          </Button>
          {canShareFiles && (
            <Button disabled={!blob} onClick={share}>
              <Share2 className="w-4 h-4" /> Share
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
