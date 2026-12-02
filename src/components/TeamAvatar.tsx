import React from 'react';
import { cn } from '@/lib/utils';
import { Player } from '@/types';
import PlayerAvatar from './PlayerAvatar';

interface TeamAvatarProps {
  player1: Player;
  player2: Player;
  className?: string;
  size?: number;
}

/** Two overlapping player avatars, used for team displays. */
const TeamAvatar: React.FC<TeamAvatarProps> = ({ player1, player2, className, size = 60 }) => {
  const inner = Math.round(size * 0.66);
  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size, height: size }}>
      <div className="absolute left-0 top-0 rounded-full ring-2 ring-background" style={{ width: inner, height: inner }}>
        <PlayerAvatar player={player1} className="h-full w-full" />
      </div>
      <div className="absolute bottom-0 right-0 rounded-full ring-2 ring-background" style={{ width: inner, height: inner }}>
        <PlayerAvatar player={player2} className="h-full w-full" />
      </div>
    </div>
  );
};

export default TeamAvatar;
