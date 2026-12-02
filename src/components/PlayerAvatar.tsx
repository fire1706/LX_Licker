'use client';

import { Player, PlayerWithOptionalStats } from '@/types';
import { cn } from '@/lib/utils';
import { avatarBackground, avatarInitials, levelBorderClass } from '@/lib/avatarColors';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';

/** The fields an avatar needs; full Player objects fit too. */
export type AvatarPlayer = Pick<Player, 'id' | 'firstName' | 'lastName' | 'acronym'> & {
  imageUrl?: string | null;
  level?: number;
};

interface PlayerAvatarProps {
  player: AvatarPlayer | Player | PlayerWithOptionalStats;
  className?: string;
}

/**
 * Round player picture with a level-coloured border. Players without a photo get their
 * initials on a colour derived from their id (no external images needed).
 */
export default function PlayerAvatar({ player, className }: PlayerAvatarProps) {
  if (!player) return null;

  const borderColorClass = levelBorderClass(player.level || 1);
  const imageUrl = player.imageUrl || undefined;
  const initials = avatarInitials(player);
  const name = `${player.firstName ?? ''} ${player.lastName ?? ''}`.trim() || initials;

  return (
    <Avatar key={imageUrl ?? 'no-image'} className={cn('border-2', borderColorClass, className)}>
      {imageUrl && <AvatarImage src={imageUrl} alt={name} className="object-cover" />}
      <AvatarFallback delayMs={imageUrl ? 400 : 0} className="text-white" style={{ background: avatarBackground(player.id) }}>
        <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden="true">
          <text
            x="20"
            y="20"
            dy="0.35em"
            textAnchor="middle"
            fill="currentColor"
            fontSize={initials.length > 2 ? 13 : 16}
            fontWeight={700}
            letterSpacing="0.02em"
            style={{ fontFamily: 'inherit' }}
          >
            {initials}
          </text>
        </svg>
        <span className="sr-only">{name}</span>
      </AvatarFallback>
    </Avatar>
  );
}

/** Small avatar + full name, for select options and compact lists. */
export function PlayerOption({
  player,
  className,
  avatarClassName,
  children,
}: {
  player: AvatarPlayer;
  className?: string;
  avatarClassName?: string;
  children?: React.ReactNode;
}) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <PlayerAvatar player={player} className={cn('h-6 w-6 border', avatarClassName)} />
      <span className="truncate">{children ?? `${player.firstName} ${player.lastName}`}</span>
    </span>
  );
}
