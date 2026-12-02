/** Stable, theme-independent colours for players without a photo. */

/** Small string hash (FNV-1a) so the same player id always gets the same colour. */
export function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Hue in degrees derived from the player id. */
export function avatarHue(id: string): number {
  return hashString(id || 'unknown') % 360;
}

/** Background for the initials avatar; dark enough for white text in both themes. */
export function avatarBackground(id: string): string {
  const hue = avatarHue(id);
  return `linear-gradient(135deg, hsl(${hue} 60% 42%), hsl(${(hue + 35) % 360} 65% 32%))`;
}

/** Solid variant (for canvas drawing). */
export function avatarColors(id: string): [string, string] {
  const hue = avatarHue(id);
  return [`hsl(${hue}, 60%, 42%)`, `hsl(${(hue + 35) % 360}, 65%, 32%)`];
}

/** Up to 3 characters to show in the circle. */
export function avatarInitials(player: { acronym?: string; firstName?: string; lastName?: string }): string {
  const acronym = (player.acronym || '').trim();
  if (acronym) return acronym.slice(0, 3).toUpperCase();
  const initials = `${player.firstName?.[0] ?? ''}${player.lastName?.[0] ?? ''}`.trim();
  return (initials || '?').toUpperCase();
}

export function levelBorderClass(level: number): string {
  if (level >= 40) return 'border-master';
  if (level >= 30) return 'border-diamond';
  if (level >= 20) return 'border-gold';
  if (level >= 10) return 'border-silver';
  return 'border-bronze';
}
