'use client';

/**
 * Bracket and table renderers shared by the tournament page (variant "page"),
 * the TV/print view and the /tv kiosk (variant "tv").
 *
 * In the "tv" variant everything is sized in `em` and the root font size is
 * derived from the available space (container query units), so up to 16 teams
 * fit a 1920x1080 screen or an A4 landscape page without scrolling.
 */
import { useMemo } from 'react';
import { Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LeagueStanding, Player, TournamentMatch, TournamentTeam } from '@/types';
import { DENode, DoubleElimBracket, groupRounds } from '@/lib/doubleElimination';
import { buildCupRounds, CupPairing } from '@/lib/tournamentViews';

export type BoardVariant = 'page' | 'tv';

type PlayerLite = Pick<Player, 'id' | 'acronym'>;

// Rough height of one match box in em (2 rows + gap) and width of a column in em.
const BOX_EM = 4.3;
const COL_EM = 12;

function acronyms(ids: string[] | undefined, players: PlayerLite[]): string {
  if (!ids || ids.length === 0) return '';
  return ids.map(id => players.find(p => p.id === id)?.acronym).filter(Boolean).join(' · ');
}

interface BoxRow {
  label: string;
  sub?: string;
  score?: number | null;
  state: 'winner' | 'loser' | 'open' | 'tbd' | 'bye';
}

function MatchBox({ rows, title, highlight, faded, footnote }: {
  rows: [BoxRow, BoxRow];
  title?: string;
  highlight?: boolean;
  faded?: boolean;
  footnote?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-[0.35em] border bg-card text-card-foreground overflow-hidden',
        highlight ? 'border-primary ring-1 ring-primary/40' : 'border-border',
        faded && 'opacity-40',
      )}
      title={title}
    >
      {rows.map((row, i) => (
        <div
          key={i}
          className={cn(
            'flex items-center justify-between gap-[0.4em] px-[0.5em] py-[0.28em] leading-tight',
            i === 1 && 'border-t border-border/70',
            row.state === 'winner' && 'font-bold',
            (row.state === 'loser' || row.state === 'tbd' || row.state === 'bye') && 'text-muted-foreground',
          )}
        >
          <span className="min-w-0 truncate">
            <span className={cn(row.state === 'bye' || row.state === 'tbd' ? 'italic' : '')}>{row.label}</span>
            {row.sub && <span className="ml-[0.4em] text-[0.68em] text-muted-foreground font-normal">{row.sub}</span>}
          </span>
          {row.score !== undefined && row.score !== null && (
            <span className={cn('tabular-nums shrink-0', row.state === 'winner' && 'text-primary')}>{row.score}</span>
          )}
        </div>
      ))}
      {footnote && <div className="px-[0.5em] pb-[0.2em] text-[0.62em] text-primary font-semibold">{footnote}</div>}
    </div>
  );
}

function Column({ title, children, variant }: { title: string; children: React.ReactNode; variant: BoardVariant }) {
  return (
    <div className={cn('flex flex-col min-w-0', variant === 'tv' ? 'flex-1' : 'w-56 shrink-0')}>
      <div className="text-[0.72em] font-semibold uppercase tracking-wide text-muted-foreground text-center mb-[0.3em] truncate">
        {title}
      </div>
      <div className={cn('flex flex-col flex-1', variant === 'tv' ? 'justify-around gap-[0.3em]' : 'justify-around gap-3')}>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Double elimination

function deRow(node: DENode, slot: 0 | 1, teams: Map<string, TournamentTeam>, match: TournamentMatch | undefined, players: PlayerLite[], showSub: boolean): BoxRow {
  const teamId = slot === 0 ? node.team1 : node.team2;
  if (!teamId) {
    return node.ready ? { label: 'BYE', state: 'bye' } : { label: 'TBD', state: 'tbd' };
  }
  const team = teams.get(teamId);
  const score = match?.isCompleted ? (slot === 0 ? match.team1Score : match.team2Score) : null;
  const state: BoxRow['state'] = node.decided && !node.isBye
    ? (node.winner === teamId ? 'winner' : 'loser')
    : node.isBye ? 'winner' : 'open';
  return {
    label: team?.name ?? 'Unknown',
    sub: showSub && team ? acronyms([team.player1, team.player2], players) : undefined,
    score,
    state,
  };
}

export function DoubleElimBoard({ bracket, teams, matches, players, variant }: {
  bracket: DoubleElimBracket;
  teams: TournamentTeam[];
  matches: TournamentMatch[];
  players: PlayerLite[];
  variant: BoardVariant;
}) {
  const teamMap = useMemo(() => new Map(teams.map(t => [t.id, t])), [teams]);
  const matchMap = useMemo(() => new Map(matches.map(m => [m.id, m])), [matches]);
  const wRounds = groupRounds(bracket, 'W');
  const lRounds = groupRounds(bracket, 'L');
  const finals = bracket.nodes.filter(n => n.side === 'GF');

  const maxW = Math.max(1, ...wRounds.map(r => r.nodes.length));
  const maxL = Math.max(0, ...lRounds.map(r => r.nodes.length));
  const cols = Math.max(wRounds.length + 1, lRounds.length);
  const showSub = variant === 'page' || teams.length <= 8;

  const box = (node: DENode) => {
    const match = node.matchId ? matchMap.get(node.matchId) : undefined;
    const playable = node.ready && !node.decided && !!node.team1 && !!node.team2;
    if (node.isReset && node.isVoid) {
      return (
        <MatchBox key={node.id} faded rows={[{ label: 'Not needed', state: 'tbd' }, { label: '—', state: 'tbd' }]} />
      );
    }
    return (
      <MatchBox
        key={node.id}
        title={node.name}
        highlight={playable}
        faded={node.isVoid || (node.isBye && variant === 'tv')}
        footnote={node.isReset && !node.ready ? 'If needed' : undefined}
        rows={[deRow(node, 0, teamMap, match, players, showSub), deRow(node, 1, teamMap, match, players, showSub)]}
      />
    );
  };

  const sectionLabel = (text: string) => (
    <div className="text-[0.8em] font-bold text-primary mb-[0.2em]">{text}</div>
  );

  // Font size: everything must fit vertically (both brackets stacked) and horizontally.
  const rowsEm = BOX_EM * (maxW + maxL) + 6;
  const style = variant === 'tv'
    ? { fontSize: `min(${(100 / rowsEm).toFixed(3)}cqh, ${(100 / (cols * COL_EM)).toFixed(3)}cqw)` }
    : undefined;

  const champion = bracket.champion ? teamMap.get(bracket.champion) : undefined;

  return (
    <div className={cn('flex flex-col', variant === 'tv' ? 'h-full w-full' : 'gap-6 overflow-x-auto text-sm')} style={style}>
      <div className="flex flex-col min-h-0" style={variant === 'tv' ? { flexGrow: BOX_EM * maxW + 3, flexBasis: 0 } : undefined}>
        {sectionLabel('Winners bracket')}
        <div className={cn('flex flex-1 min-h-0', variant === 'tv' ? 'gap-[0.8em]' : 'gap-6 min-w-max')}>
          {wRounds.map(r => (
            <Column key={`w${r.round}`} title={r.name} variant={variant}>{r.nodes.map(box)}</Column>
          ))}
          <Column title="Grand final" variant={variant}>
            {finals.map(box)}
            {champion && (
              <div className="flex items-center justify-center gap-[0.4em] font-bold text-primary">
                <Trophy className="w-[1.2em] h-[1.2em]" /> <span className="truncate">{champion.name}</span>
              </div>
            )}
          </Column>
        </div>
      </div>
      {lRounds.length > 0 && (
        <div className={cn('flex flex-col min-h-0', variant === 'tv' && 'mt-[0.6em]')} style={variant === 'tv' ? { flexGrow: BOX_EM * maxL + 3, flexBasis: 0 } : undefined}>
          {sectionLabel('Losers bracket')}
          <div className={cn('flex flex-1 min-h-0', variant === 'tv' ? 'gap-[0.8em]' : 'gap-6 min-w-max')}>
            {lRounds.map(r => (
              <Column key={`l${r.round}`} title={r.name} variant={variant}>{r.nodes.map(box)}</Column>
            ))}
            {variant === 'tv' && Array.from({ length: Math.max(0, cols - lRounds.length) }).map((_, i) => <div key={i} className="flex-1" />)}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cup (knockout)

function cupRow(p: CupPairing, slot: 0 | 1, players: PlayerLite[], showSub: boolean): BoxRow {
  const name = slot === 0 ? p.team1Name : p.team2Name;
  if (p.isPlaceholder) return { label: 'TBD', state: 'tbd' };
  if (!name) return { label: 'BYE', state: 'bye' };
  const score = slot === 0 ? p.score1 : p.score2;
  return {
    label: name,
    sub: showSub ? acronyms(slot === 0 ? p.team1Ids : p.team2Ids, players) : undefined,
    score: p.isBye ? undefined : score,
    state: p.winner ? (p.winner === name ? 'winner' : 'loser') : 'open',
  };
}

export function CupBoard({ matches, teamCount, winner, players, variant }: {
  matches: TournamentMatch[];
  teamCount: number;
  winner?: string;
  players: PlayerLite[];
  variant: BoardVariant;
}) {
  const rounds = useMemo(() => buildCupRounds(matches, teamCount), [matches, teamCount]);
  const maxBoxes = Math.max(1, ...rounds.map(r => r.pairings.length));
  const cols = rounds.length + 1;
  const style = { fontSize: `min(${(100 / (BOX_EM * maxBoxes + 3)).toFixed(3)}cqh, ${(100 / (cols * COL_EM)).toFixed(3)}cqw)` };

  return (
    <div className="flex h-full w-full gap-[0.8em]" style={style}>
      {rounds.map(r => (
        <Column key={r.round} title={r.name} variant={variant}>
          {r.pairings.map(p => (
            <MatchBox
              key={p.key}
              faded={p.isBye}
              highlight={!p.isPlaceholder && !p.isBye && !p.winner && p.team2Name !== null}
              footnote={p.isGoldenGoal ? 'Golden goal' : undefined}
              rows={[cupRow(p, 0, players, teamCount <= 8), cupRow(p, 1, players, teamCount <= 8)]}
            />
          ))}
        </Column>
      ))}
      <Column title="Champion" variant={variant}>
        <div className="flex flex-col items-center justify-center text-center gap-[0.3em]">
          <Trophy className={cn('w-[2.5em] h-[2.5em]', winner ? 'text-yellow-500' : 'text-muted-foreground/40')} />
          <span className={cn('font-bold', winner ? 'text-[1.3em]' : 'text-muted-foreground italic')}>{winner ?? 'TBD'}</span>
        </div>
      </Column>
    </div>
  );
}

// ---------------------------------------------------------------------------
// League table

export function LeagueBoard({ standings, teams, players, matches }: {
  standings: LeagueStanding[];
  teams: TournamentTeam[];
  players: PlayerLite[];
  matches: TournamentMatch[];
}) {
  const remaining = matches.filter(m => !m.isCompleted && !m.isBye).length;
  const rowsEm = (standings.length + 1) * 2.05 + 2.5;
  const style = { fontSize: `min(${(100 / rowsEm).toFixed(3)}cqh, 2.4cqw)` };
  const teamById = new Map(teams.map(t => [t.id, t]));
  const cell = 'px-[0.5em] py-[0.32em] text-center tabular-nums';

  return (
    <div className="h-full w-full flex flex-col" style={style}>
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-[0.75em] uppercase tracking-wide text-muted-foreground border-b-2 border-border">
            <th className={cn(cell, 'w-[2.5em]')}>#</th>
            <th className={cn(cell, 'text-left')}>Team</th>
            {['P', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts'].map(h => <th key={h} className={cell}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {standings.map((s, i) => {
            const team = teamById.get(s.teamId);
            return (
              <tr key={s.teamId} className={cn('border-b border-border/60', i === 0 && s.played > 0 && 'bg-primary/10')}>
                <td className={cn(cell, 'font-bold')}>{i + 1}</td>
                <td className="px-[0.5em] py-[0.32em] text-left font-semibold truncate max-w-0 w-[40%]">
                  {s.teamName}
                  {team && <span className="ml-[0.5em] text-[0.65em] text-muted-foreground font-normal">{acronyms([team.player1, team.player2], players)}</span>}
                </td>
                <td className={cell}>{s.played}</td>
                <td className={cell}>{s.wins}</td>
                <td className={cell}>{s.draws}</td>
                <td className={cell}>{s.losses}</td>
                <td className={cell}>{s.goalsFor}</td>
                <td className={cell}>{s.goalsAgainst}</td>
                <td className={cell}>{s.goalDifference > 0 ? `+${s.goalDifference}` : s.goalDifference}</td>
                <td className={cn(cell, 'font-bold text-primary')}>{s.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mt-auto pt-[0.4em] text-[0.7em] text-muted-foreground">
        {remaining > 0 ? `${remaining} match${remaining === 1 ? '' : 'es'} remaining` : 'All matches played'}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

export interface TournamentDetailData {
  id: string;
  name: string;
  type: string;
  status: string;
  winner?: string;
  teams: TournamentTeam[];
  matchesData: TournamentMatch[];
  standings?: LeagueStanding[];
  bracket?: unknown;
}

/** Picks the right board for the tournament type (TV variant). */
export function TournamentBoard({ tournament, players }: { tournament: TournamentDetailData; players: PlayerLite[] }) {
  if (tournament.type === 'league') {
    return (
      <LeagueBoard
        standings={tournament.standings ?? []}
        teams={tournament.teams}
        players={players}
        matches={tournament.matchesData}
      />
    );
  }
  if (tournament.type === 'double_elimination' && tournament.bracket) {
    return (
      <DoubleElimBoard
        bracket={tournament.bracket as DoubleElimBracket}
        teams={tournament.teams}
        matches={tournament.matchesData}
        players={players}
        variant="tv"
      />
    );
  }
  return (
    <CupBoard
      matches={tournament.matchesData}
      teamCount={tournament.teams.length}
      winner={tournament.winner}
      players={players}
      variant="tv"
    />
  );
}

