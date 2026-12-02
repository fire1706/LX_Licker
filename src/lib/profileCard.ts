/**
 * Draws a shareable player card on a canvas (client-side only, no external services).
 * The card always uses a dark design so it looks the same whatever theme the sharer uses.
 */
import { avatarColors, avatarInitials } from './avatarColors';

export interface ProfileCardAchievement {
  name: string;
  xp: number;
  /** Optional SVG markup for the icon (drawn in the accent colour). */
  iconSvg?: string;
}

export interface ProfileCardData {
  id: string;
  firstName: string;
  lastName: string;
  nickname?: string;
  acronym: string;
  imageUrl?: string;
  elo: number;
  highestElo: number;
  level: number;
  wins: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  rank?: number | null;
  totalPlayers?: number;
  seasonTitles?: string[];
  achievements: ProfileCardAchievement[];
  crownSvg?: string;
}

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

const LEVEL_COLORS: Array<[number, string, string]> = [
  [40, 'Master', 'hsl(270, 93%, 65%)'],
  [30, 'Diamond', 'hsl(198, 93%, 65%)'],
  [20, 'Gold', 'hsl(45, 93%, 55%)'],
  [10, 'Silver', 'hsl(240, 5%, 80%)'],
  [0, 'Bronze', 'hsl(25, 77%, 45%)'],
];

export function levelTier(level: number): { name: string; color: string } {
  const [, name, color] = LEVEL_COLORS.find(([min]) => level >= min) ?? LEVEL_COLORS[LEVEL_COLORS.length - 1];
  return { name, color };
}

const ACCENT = 'hsl(45, 100%, 55%)';
const TEXT = '#fafafa';
const MUTED = 'rgba(250, 250, 250, 0.62)';

function loadImage(src: string, crossOrigin = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image failed to load'));
    img.src = src;
  });
}

/** Load an SVG string as an image, recoloured with `color` (for currentColor icons). */
function loadSvg(svg: string, color: string): Promise<HTMLImageElement> {
  const coloured = svg.replace(/currentColor/g, color);
  const withNs = coloured.includes('xmlns=') ? coloured : coloured.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(withNs)}`);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Shrink the font until the text fits in maxWidth. */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, weight: number, family: string, min = 28) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > min && ctx.measureText(text).width > maxWidth) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

async function drawPhoto(ctx: CanvasRenderingContext2D, data: ProfileCardData, cx: number, cy: number, r: number, family: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  let drawn = false;
  if (data.imageUrl) {
    try {
      const isData = data.imageUrl.startsWith('data:');
      const img = await loadImage(data.imageUrl, !isData);
      const side = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, cx - r, cy - r, r * 2, r * 2);
      // A cross-origin picture without CORS headers would make the canvas unexportable; test early.
      ctx.getImageData(cx, cy, 1, 1);
      drawn = true;
    } catch {
      drawn = false;
    }
  }
  if (!drawn) {
    const [c1, c2] = avatarColors(data.id);
    const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    const initials = avatarInitials(data);
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${initials.length > 2 ? r * 0.62 : r * 0.78}px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, cx, cy + r * 0.04);
  }
  ctx.restore();
}

/** Render the card and return the canvas. */
export async function renderProfileCard(data: ProfileCardData, fontFamily?: string): Promise<HTMLCanvasElement> {
  const family = fontFamily || 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');

  const W = CARD_WIDTH;
  const H = CARD_HEIGHT;
  const tier = levelTier(data.level);
  const [hueA] = avatarColors(data.id);

  // Background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0b1020');
  bg.addColorStop(1, '#151a2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Soft colour glow behind the photo (player colour)
  const glow = ctx.createRadialGradient(W / 2, 330, 40, W / 2, 330, 620);
  glow.addColorStop(0, hueA.replace('hsl(', 'hsla(').replace(')', ', 0.55)'));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = ACCENT;
  ctx.font = `800 40px ${family}`;
  ctx.fillText('LX KICKER', 64, 96);
  ctx.textAlign = 'right';
  ctx.fillStyle = MUTED;
  ctx.font = `500 32px ${family}`;
  ctx.fillText(new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), W - 64, 96);

  // Photo with level ring
  const cx = W / 2;
  const cy = 340;
  const r = 170;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
  ctx.fillStyle = tier.color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
  ctx.fillStyle = '#0b1020';
  ctx.fill();
  await drawPhoto(ctx, data, cx, cy, r, family);

  // Season crown above the photo
  const titles = data.seasonTitles ?? [];
  if (titles.length > 0 && data.crownSvg) {
    try {
      const crown = await loadSvg(data.crownSvg, ACCENT);
      ctx.save();
      ctx.translate(cx + r * 0.72, cy - r * 0.82);
      ctx.rotate(0.35);
      ctx.drawImage(crown, -48, -48, 96, 96);
      ctx.restore();
    } catch {
      /* crown is decoration only */
    }
  }

  // Name
  ctx.textAlign = 'center';
  ctx.fillStyle = TEXT;
  const display = data.nickname || data.firstName;
  ctx.fillText(fitText(ctx, display, W - 160, 92, 800, family), cx, 640);
  ctx.fillStyle = MUTED;
  const sub = data.nickname ? `${data.firstName} ${data.lastName}` : data.lastName;
  ctx.fillText(fitText(ctx, sub, W - 200, 40, 500, family, 24), cx, 694);

  // Level pill
  const pill = `Level ${data.level} · ${tier.name}`;
  ctx.font = `700 32px ${family}`;
  const pw = ctx.measureText(pill).width + 56;
  roundRect(ctx, cx - pw / 2, 724, pw, 56, 28);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = tier.color;
  ctx.stroke();
  ctx.fillStyle = tier.color;
  ctx.textBaseline = 'middle';
  ctx.fillText(pill, cx, 753);
  ctx.textBaseline = 'alphabetic';

  // Stat tiles
  const games = data.wins + data.losses;
  const winRate = games > 0 ? Math.round((data.wins / games) * 100) : 0;
  const tiles: Array<[string, string]> = [
    ['ELO', Math.round(data.elo).toString()],
    ['W / L', `${data.wins} / ${data.losses}`],
    ['Win rate', `${winRate}%`],
  ];
  const tileY = 820;
  const tileH = 170;
  const gap = 24;
  const tileW = (W - 128 - gap * 2) / 3;
  tiles.forEach(([label, value], i) => {
    const x = 64 + i * (tileW + gap);
    roundRect(ctx, x, tileY, tileW, tileH, 28);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();
    ctx.fillStyle = i === 0 ? ACCENT : TEXT;
    ctx.fillText(fitText(ctx, value, tileW - 32, 64, 800, family, 32), x + tileW / 2, tileY + 92);
    ctx.fillStyle = MUTED;
    ctx.font = `600 28px ${family}`;
    ctx.fillText(label.toUpperCase(), x + tileW / 2, tileY + 140);
  });

  // Secondary line: rank, peak, season titles
  const extras: string[] = [];
  if (data.rank && data.totalPlayers) extras.push(`#${data.rank} of ${data.totalPlayers}`);
  extras.push(`Peak ${Math.round(data.highestElo)}`);
  if (titles.length > 0) extras.push(`Season champion ${titles.join(', ')}`);
  ctx.fillStyle = MUTED;
  ctx.fillText(fitText(ctx, extras.join('  ·  '), W - 128, 32, 600, family, 22), cx, 1046);

  // Achievements
  const top = data.achievements.slice(0, 3);
  if (top.length > 0) {
    const aw = (W - 128 - gap * (top.length - 1)) / top.length;
    const ay = 1084;
    const ah = 160;
    for (let i = 0; i < top.length; i++) {
      const a = top[i];
      const x = 64 + i * (aw + gap);
      roundRect(ctx, x, ay, aw, ah, 24);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.stroke();
      if (a.iconSvg) {
        try {
          const icon = await loadSvg(a.iconSvg, ACCENT);
          ctx.drawImage(icon, x + aw / 2 - 28, ay + 22, 56, 56);
        } catch {
          /* icon is decoration only */
        }
      }
      ctx.fillStyle = TEXT;
      ctx.fillText(fitText(ctx, a.name, aw - 28, 30, 700, family, 20), x + aw / 2, ay + 116);
      ctx.fillStyle = MUTED;
      ctx.font = `600 24px ${family}`;
      ctx.fillText(`+${a.xp} XP`, x + aw / 2, ay + 146);
    }
  } else {
    ctx.fillStyle = MUTED;
    ctx.font = `500 30px ${family}`;
    ctx.fillText('No achievements yet – the hunt is on!', cx, 1170);
  }

  // Footer
  ctx.fillStyle = 'rgba(250,250,250,0.4)';
  ctx.font = `500 26px ${family}`;
  ctx.fillText(`${games} matches · ${data.goalsFor} goals scored`, cx, H - 48);

  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Could not create the image'))), 'image/png');
  });
}

export function cardFileName(data: Pick<ProfileCardData, 'firstName' | 'lastName'>): string {
  const slug = `${data.firstName}-${data.lastName}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return `kicker-${slug || 'player'}.png`;
}
