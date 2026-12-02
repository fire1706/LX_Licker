import { getDb } from '@/lib/database';
import { calculateStatsAndAchievements } from '@/lib/calculateStats';
import { Match, Player } from '@/types';

export type CsvFormat = 'excel' | 'excel-semicolon' | 'sheets';

/**
 * excel           UTF-8 with BOM, comma separated, CRLF (Excel in English locales)
 * excel-semicolon UTF-8 with BOM, semicolon separated, decimal comma (Excel in BE/NL/FR/DE locales)
 * sheets          UTF-8 without BOM, comma separated (Google Sheets: File > Import, or =IMPORTDATA(url))
 */
export function parseFormat(value: string | null): CsvFormat {
  return value === 'excel-semicolon' || value === 'sheets' ? value : 'excel';
}

type Cell = string | number | null | undefined;

function cell(value: Cell, format: CsvFormat): string {
  if (value === null || value === undefined) return '';
  let s: string;
  if (typeof value === 'number') {
    s = String(Math.round(value * 100) / 100);
    if (format === 'excel-semicolon') s = s.replace('.', ',');
  } else {
    s = value;
    // Stop spreadsheet formula injection from names like "=HYPERLINK(...)".
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  }
  const sep = format === 'excel-semicolon' ? ';' : ',';
  return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: Cell[][], format: CsvFormat): string {
  const sep = format === 'excel-semicolon' ? ';' : ',';
  const lines = [header, ...rows].map(r => r.map(v => cell(v, format)).join(sep));
  const body = lines.join('\r\n') + '\r\n';
  return format === 'sheets' ? body : '﻿' + body;
}

/** "2026-12-01 14:05:09" in the server's local time: ISO 8601 date order, and Excel/Sheets parse it as a date-time. */
export function isoLocal(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

interface MatchRow {
  id: string; date: string;
  team1Player1: string; team1Player2: string; team2Player1: string; team2Player2: string;
  team1Score: number; team2Score: number;
}

function loadData() {
  const db = getDb();
  const playerRows = db.prepare('SELECT id, firstName, lastName, acronym, nickname, imageUrl, status, createdAt FROM players').all() as Array<{
    id: string; firstName: string; lastName: string; acronym: string; nickname: string | null; imageUrl: string | null; status: 'active' | 'retired'; createdAt: string | null;
  }>;
  const matchRows = db.prepare(`
    SELECT id, date, team1Player1, team1Player2, team2Player1, team2Player2, team1Score, team2Score
    FROM matches ORDER BY date ASC
  `).all() as MatchRow[];
  const matches: Match[] = matchRows.map(r => ({
    id: r.id,
    team1: [r.team1Player1, r.team1Player2],
    team2: [r.team2Player1, r.team2Player2],
    team1Score: r.team1Score,
    team2Score: r.team2Score,
    date: r.date,
    players: [r.team1Player1, r.team1Player2, r.team2Player1, r.team2Player2],
  }));
  const basePlayers = playerRows.map(p => ({
    id: p.id, firstName: p.firstName, lastName: p.lastName, acronym: p.acronym,
    nickname: p.nickname || undefined, imageUrl: p.imageUrl || undefined, status: p.status,
  }));
  const { playersWithStats, matchesWithElo } = calculateStatsAndAchievements(basePlayers, matches);
  return { playerRows, playersWithStats, matchesWithElo };
}

export function playersCsv(format: CsvFormat): string {
  const { playerRows, playersWithStats } = loadData();
  const created = new Map(playerRows.map(p => [p.id, p.createdAt]));
  const sorted = [...playersWithStats].sort((a: Player, b: Player) => b.elo - a.elo);
  const header = [
    'Rank', 'First name', 'Last name', 'Acronym', 'Nickname', 'Status', 'Elo', 'Highest Elo', 'Lowest Elo',
    'Matches', 'Wins', 'Losses', 'Win rate %', 'Goals for', 'Goals against', 'Goal difference',
    'Level', 'XP', 'Current win streak', 'Longest win streak', 'Longest loss streak', 'Achievements', 'Created', 'Player ID',
  ];
  const rows = sorted.map((p, i) => {
    const played = p.wins + p.losses;
    return [
      i + 1, p.firstName, p.lastName, p.acronym, p.nickname ?? '', p.status,
      Math.round(p.elo), Math.round(p.highestElo), Math.round(p.lowestElo),
      played, p.wins, p.losses, played ? Math.round((p.wins / played) * 1000) / 10 : 0,
      p.goalsFor, p.goalsAgainst, p.goalsFor - p.goalsAgainst,
      p.level, p.xp, p.currentWinStreak, p.longestWinStreak, p.longestLossStreak,
      p.achievements?.length ?? 0, isoLocal(created.get(p.id) ?? null), p.id,
    ];
  });
  return toCsv(header, rows, format);
}

export function matchesCsv(format: CsvFormat): string {
  const { playersWithStats, matchesWithElo } = loadData();
  const name = new Map(playersWithStats.map(p => [p.id, `${p.firstName} ${p.lastName}`]));
  const n = (id: string) => name.get(id) ?? id;
  const header = [
    'Date', 'Team 1 player 1', 'Team 1 player 2', 'Team 2 player 1', 'Team 2 player 2',
    'Team 1 score', 'Team 2 score', 'Winner', 'Elo change team 1', 'Elo change team 2', 'Match ID',
  ];
  const rows = [...matchesWithElo]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(m => [
      isoLocal(m.date), n(m.team1[0]), n(m.team1[1]), n(m.team2[0]), n(m.team2[1]),
      m.team1Score, m.team2Score,
      m.team1Score > m.team2Score ? 'Team 1' : m.team2Score > m.team1Score ? 'Team 2' : 'Draw',
      m.eloChange ? Math.round(m.eloChange.team1 * 10) / 10 : null,
      m.eloChange ? Math.round(m.eloChange.team2 * 10) / 10 : null,
      m.id,
    ]);
  return toCsv(header, rows, format);
}
