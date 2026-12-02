/**
 * Win probability & fair-team helpers.
 *
 * Pure functions with no imports, so they run in the browser, on the server and
 * under `node --test` (see tests/winProbability.test.mjs).
 *
 * The expectation formula is the same one the ELO calculation in
 * src/lib/calculateStats.ts uses: a team's rating is the average ELO of its two
 * players and
 *   expected = 1 / (1 + 10^((opponentRating - myRating) / 400))
 */

export const ELO_K_FACTOR = 32;
export const DEFAULT_ELO = 1200;

/** Average rating of a team (missing ratings count as the starting ELO). */
export function teamRating(elos: ReadonlyArray<number | undefined | null>): number {
  if (elos.length === 0) return DEFAULT_ELO;
  const sum = elos.reduce<number>((acc, e) => acc + (typeof e === 'number' && Number.isFinite(e) ? e : DEFAULT_ELO), 0);
  return sum / elos.length;
}

/** Standard ELO expectation of a side rated `myRating` against `opponentRating` (0..1). */
export function expectedScore(myRating: number, opponentRating: number): number {
  return 1 / (1 + Math.pow(10, (opponentRating - myRating) / 400));
}

/** Win probability of each team, from the players' ELO ratings. Always sums to 1. */
export function winProbability(
  team1Elos: ReadonlyArray<number | undefined | null>,
  team2Elos: ReadonlyArray<number | undefined | null>,
): { team1: number; team2: number } {
  const team1 = expectedScore(teamRating(team1Elos), teamRating(team2Elos));
  return { team1, team2: 1 - team1 };
}

/**
 * ELO a team gains on a win / loses on a loss before the margin-of-victory
 * multiplier (which depends on the final score).
 */
export function potentialEloChange(
  team1Elos: ReadonlyArray<number | undefined | null>,
  team2Elos: ReadonlyArray<number | undefined | null>,
  kFactor: number = ELO_K_FACTOR,
): { team1: { win: number; loss: number }; team2: { win: number; loss: number } } {
  const p = winProbability(team1Elos, team2Elos);
  return {
    team1: { win: kFactor * (1 - p.team1), loss: -kFactor * p.team1 },
    team2: { win: kFactor * (1 - p.team2), loss: -kFactor * p.team2 },
  };
}

/** Same multiplier as calculateStats: rewards decisive wins (applied when the difference is >= 2). */
export function marginOfVictoryMultiplier(team1Score: number, team2Score: number): number {
  const diff = Math.abs(team1Score - team2Score);
  return diff >= 2 ? 1 + Math.pow((diff - 2) / 9, 2) : 1;
}

/** Distance from a perfectly even match: 0 = 50/50, 0.5 = certain. */
export function imbalance(team1WinProbability: number): number {
  return Math.abs(team1WinProbability - 0.5);
}

export interface RatedPlayer {
  id: string;
  elo?: number | null;
}

export interface TeamSplit<P extends RatedPlayer = RatedPlayer> {
  team1: [P, P];
  team2: [P, P];
  /** Win probability of team1 (team2 = 1 - team1). */
  team1WinProbability: number;
  /** |p - 0.5|, lower is fairer. */
  imbalance: number;
}

/** The three distinct ways to split four players into two teams of two. */
export function splitsOfFour<P extends RatedPlayer>(players: readonly [P, P, P, P] | readonly P[]): TeamSplit<P>[] {
  if (players.length !== 4) throw new Error('splitsOfFour needs exactly 4 players');
  const [a, b, c, d] = players;
  const pairs: Array<[[P, P], [P, P]]> = [
    [[a, b], [c, d]],
    [[a, c], [b, d]],
    [[a, d], [b, c]],
  ];
  return pairs.map(([team1, team2]) => {
    const p = winProbability([team1[0].elo, team1[1].elo], [team2[0].elo, team2[1].elo]).team1;
    return { team1, team2, team1WinProbability: p, imbalance: imbalance(p) };
  });
}

/** All k-element combinations of `items`, in input order. */
export function combinations<T>(items: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const pick: T[] = [];
  const walk = (start: number) => {
    if (pick.length === k) { out.push([...pick]); return; }
    for (let i = start; i <= items.length - (k - pick.length); i++) {
      pick.push(items[i]);
      walk(i + 1);
      pick.pop();
    }
  };
  if (k >= 0 && k <= items.length) walk(0);
  return out;
}

/**
 * Most balanced 2v2 splits among the given players (4 or more), ranked by
 * closeness to 50/50. With more than four players every group of four is
 * considered. Ties are broken by input order, so put preferred players first.
 * The stronger team is always returned as team1-or-team2 as found; callers can
 * display either side first.
 */
export function rankBalancedSplits<P extends RatedPlayer>(players: readonly P[], limit = 5): TeamSplit<P>[] {
  if (players.length < 4) return [];
  const all: TeamSplit<P>[] = [];
  for (const four of combinations(players, 4)) all.push(...splitsOfFour(four));
  // Array.prototype.sort is stable, so equal imbalances keep input order.
  all.sort((x, y) => x.imbalance - y.imbalance);
  return all.slice(0, Math.max(0, limit));
}

/** Rounded percentage pair that always sums to 100 (e.g. 0.534 -> [53, 47]). */
export function toPercentages(team1WinProbability: number): [number, number] {
  const t1 = Math.round(team1WinProbability * 100);
  return [t1, 100 - t1];
}
