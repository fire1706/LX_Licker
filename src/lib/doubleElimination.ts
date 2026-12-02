/**
 * Double-elimination bracket engine (pure functions, no I/O).
 *
 * A bracket is a static list of nodes (one per potential match) built once from
 * the seeded team list. Results are stored separately as `nodeId -> {winner, loser}`.
 * `resolveBracket` replays the results through the structure in topological
 * order and derives who plays where, byes, and the champion. Because everything
 * is derived, editing an earlier result simply re-resolves the bracket.
 *
 * Layout for P = next power of two >= team count, k = log2(P):
 *  - Winners bracket (W): rounds 1..k, P/2^r matches per round.
 *  - Losers bracket (L): rounds 1..2(k-1).
 *      odd round 1:     losers of W1, paired.
 *      even round 2j:   winners of L(2j-1) vs. losers dropping from W(j+1).
 *      odd round 2j+1:  winners of L(2j), paired.
 *  - Grand final (GF): W champion vs. L champion (for 2 teams: loser of W1).
 *  - Optional reset (GF2): played only if the L champion wins GF.
 *
 * Seeds beyond the team count are byes. A node whose opponent can never arrive
 * (a bye, or an empty feeder) is decided automatically.
 */

export type BracketSide = 'W' | 'L' | 'GF';

export type SlotSource =
  | { type: 'seed'; seed: number } // 1-based seed; seed > teamCount means bye
  | { type: 'winner'; node: string }
  | { type: 'loser'; node: string };

export interface DENodeStructure {
  id: string;
  side: BracketSide;
  round: number; // round within its side (GF: 1, reset: 2)
  index: number; // position within the round
  name: string; // human readable round name
  sources: [SlotSource, SlotSource];
  isReset?: boolean;
}

export interface DENode extends DENodeStructure {
  team1: string | null;
  team2: string | null;
  /** True once both slots are known (a team or a definite empty). */
  ready: boolean;
  /** Decided without a match (bye / empty). */
  isBye: boolean;
  /** Node is never going to be played (e.g. reset not needed, both slots empty). */
  isVoid: boolean;
  winner: string | null;
  loser: string | null;
  decided: boolean;
  matchId?: string;
}

export interface DEResult {
  winner: string;
  loser: string;
}

export interface DoubleElimBracket {
  format: 'double_elimination';
  version: 1;
  /** Team ids in seed order (index 0 = seed 1). */
  seeds: string[];
  bracketReset: boolean;
  nodes: DENode[];
  /** nodeId -> result; only applied while the node still has exactly these two teams */
  results: Record<string, DEResult>;
  /** nodeId -> tournament_matches.id */
  matchIds: Record<string, string>;
  champion: string | null;
}

/** Standard bracket order of seeds, e.g. 8 -> [1,8,4,5,2,7,3,6]. */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap(s => [s, n + 1 - s]);
  }
  return order;
}

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

function wName(round: number, k: number): string {
  if (round === k) return 'WB Final';
  if (round === k - 1) return 'WB Semi-final';
  return `WB Round ${round}`;
}

function lName(round: number, total: number): string {
  if (round === total) return 'LB Final';
  return `LB Round ${round}`;
}

export const nodeId = (side: BracketSide, round: number, index: number) =>
  side === 'GF' ? (round === 1 ? 'GF' : 'GF2') : `${side}${round}-${index}`;

/** Build the static node structure for `teamCount` teams. */
export function buildStructure(teamCount: number, bracketReset: boolean): DENodeStructure[] {
  if (teamCount < 2) throw new Error('Double elimination needs at least 2 teams.');
  const size = nextPowerOfTwo(teamCount);
  const k = Math.log2(size);
  const nodes: DENodeStructure[] = [];

  // Winners bracket
  const order = seedOrder(size);
  for (let r = 1; r <= k; r++) {
    const count = size / 2 ** r;
    for (let i = 0; i < count; i++) {
      const sources: [SlotSource, SlotSource] =
        r === 1
          ? [{ type: 'seed', seed: order[2 * i] }, { type: 'seed', seed: order[2 * i + 1] }]
          : [{ type: 'winner', node: nodeId('W', r - 1, 2 * i) }, { type: 'winner', node: nodeId('W', r - 1, 2 * i + 1) }];
      nodes.push({ id: nodeId('W', r, i), side: 'W', round: r, index: i, name: wName(r, k), sources });
    }
  }

  // Losers bracket
  const lRounds = 2 * (k - 1);
  for (let r = 1; r <= lRounds; r++) {
    let count: number;
    if (r === 1) count = size / 4;
    else if (r % 2 === 0) count = size / 2 ** (r / 2 + 1);
    else count = size / 2 ** ((r + 1) / 2 + 1);
    for (let i = 0; i < count; i++) {
      let sources: [SlotSource, SlotSource];
      if (r === 1) {
        sources = [{ type: 'loser', node: nodeId('W', 1, 2 * i) }, { type: 'loser', node: nodeId('W', 1, 2 * i + 1) }];
      } else if (r % 2 === 0) {
        const j = r / 2; // losers come from W(j+1)
        // Alternate the drop-in order to avoid immediate rematches.
        const dropIndex = j % 2 === 1 ? count - 1 - i : i;
        sources = [{ type: 'winner', node: nodeId('L', r - 1, i) }, { type: 'loser', node: nodeId('W', j + 1, dropIndex) }];
      } else {
        sources = [{ type: 'winner', node: nodeId('L', r - 1, 2 * i) }, { type: 'winner', node: nodeId('L', r - 1, 2 * i + 1) }];
      }
      nodes.push({ id: nodeId('L', r, i), side: 'L', round: r, index: i, name: lName(r, lRounds), sources });
    }
  }

  // Grand final (+ optional reset)
  const lbChampion: SlotSource = lRounds > 0
    ? { type: 'winner', node: nodeId('L', lRounds, 0) }
    : { type: 'loser', node: nodeId('W', 1, 0) };
  const gfSources: [SlotSource, SlotSource] = [{ type: 'winner', node: nodeId('W', k, 0) }, lbChampion];
  nodes.push({ id: 'GF', side: 'GF', round: 1, index: 0, name: 'Grand Final', sources: gfSources });
  if (bracketReset) {
    nodes.push({ id: 'GF2', side: 'GF', round: 2, index: 0, name: 'Grand Final (Reset)', sources: gfSources, isReset: true });
  }
  return nodes;
}

/** Create a fresh bracket from team ids in seed order (best first). */
export function createDoubleElimBracket(seededTeamIds: string[], bracketReset = true): DoubleElimBracket {
  const structure = buildStructure(seededTeamIds.length, bracketReset);
  return resolveBracket({
    format: 'double_elimination',
    version: 1,
    seeds: [...seededTeamIds],
    bracketReset,
    nodes: structure.map(s => emptyNode(s)),
    results: {},
    matchIds: {},
    champion: null,
  });
}

function emptyNode(s: DENodeStructure): DENode {
  return {
    ...s,
    team1: null, team2: null, ready: false, isBye: false, isVoid: false,
    winner: null, loser: null, decided: false,
  };
}

function structureOf(n: DENode): DENodeStructure {
  const s: DENodeStructure = { id: n.id, side: n.side, round: n.round, index: n.index, name: n.name, sources: n.sources };
  if (n.isReset) s.isReset = true;
  return s;
}

/**
 * Replay `bracket.results` through the structure. Results that don't match the
 * node's current teams (because an earlier result changed) are dropped.
 */
export function resolveBracket(bracket: DoubleElimBracket): DoubleElimBracket {
  const byId = new Map<string, DENode>();
  const results: Record<string, DEResult> = {};
  const nodes: DENode[] = [];

  // A slot value: undefined = not known yet, null = definitely empty, string = team
  const slotValue = (src: SlotSource): string | null | undefined => {
    if (src.type === 'seed') return src.seed <= bracket.seeds.length ? bracket.seeds[src.seed - 1] : null;
    const from = byId.get(src.node);
    if (!from || !from.decided) return undefined;
    return src.type === 'winner' ? from.winner : from.loser;
  };

  for (const original of bracket.nodes) {
    const node = emptyNode(structureOf(original));
    const v1 = slotValue(node.sources[0]);
    const v2 = slotValue(node.sources[1]);
    node.team1 = v1 ?? null;
    node.team2 = v2 ?? null;
    node.ready = v1 !== undefined && v2 !== undefined;

    if (node.isReset) {
      // Reset is only played if the losers-bracket champion won the first final.
      const gf = byId.get('GF');
      if (!gf || !gf.decided) {
        node.ready = false;
      } else if (gf.isVoid || gf.isBye || gf.winner !== gf.team2) {
        node.ready = true;
        node.decided = true;
        node.isVoid = true;
      }
    }

    if (node.ready && !node.decided) {
      if (node.team1 && node.team2) {
        const r = bracket.results[node.id];
        const sameTeams = r && (
          (r.winner === node.team1 && r.loser === node.team2) ||
          (r.winner === node.team2 && r.loser === node.team1)
        );
        if (r && sameTeams) {
          node.winner = r.winner;
          node.loser = r.loser;
          node.decided = true;
          results[node.id] = r;
        }
      } else {
        // Bye (one team) or void (no team): decided without a match.
        node.decided = true;
        node.winner = node.team1 ?? node.team2;
        node.loser = null;
        node.isBye = node.winner !== null;
        node.isVoid = node.winner === null;
      }
    }

    if (bracket.matchIds[node.id]) node.matchId = bracket.matchIds[node.id];
    byId.set(node.id, node);
    nodes.push(node);
  }

  const gf = byId.get('GF');
  const reset = byId.get('GF2');
  let champion: string | null = null;
  if (gf?.decided) {
    if (reset && !reset.isVoid) champion = reset.decided ? reset.winner : null;
    else champion = gf.winner;
  }

  return { ...bracket, nodes, results, champion };
}

/** Record (or change) the result of a node and re-resolve. */
export function recordResult(bracket: DoubleElimBracket, nodeIdToSet: string, winnerTeamId: string): DoubleElimBracket {
  const node = bracket.nodes.find(n => n.id === nodeIdToSet);
  if (!node) throw new Error(`Unknown bracket node ${nodeIdToSet}`);
  if (!node.ready || !node.team1 || !node.team2) throw new Error(`Match ${nodeIdToSet} is not ready to be played.`);
  if (winnerTeamId !== node.team1 && winnerTeamId !== node.team2) throw new Error('Winner must be one of the two teams.');
  const loser = winnerTeamId === node.team1 ? node.team2 : node.team1;
  return resolveBracket({ ...bracket, results: { ...bracket.results, [nodeIdToSet]: { winner: winnerTeamId, loser } } });
}

/** Remove a result (e.g. when a score is cleared) and re-resolve. */
export function clearResult(bracket: DoubleElimBracket, nodeIdToClear: string): DoubleElimBracket {
  const results = { ...bracket.results };
  delete results[nodeIdToClear];
  return resolveBracket({ ...bracket, results });
}

/** Nodes with two known teams still waiting for a result. */
export function playableNodes(bracket: DoubleElimBracket): DENode[] {
  return bracket.nodes.filter(n => n.ready && !n.decided && n.team1 && n.team2);
}

/** All nodes whose participants depend (transitively) on the given node. */
export function dependentNodeIds(bracket: DoubleElimBracket, fromId: string): string[] {
  const result = new Set<string>();
  const queue = [fromId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of bracket.nodes) {
      if (result.has(n.id)) continue;
      const feeds = n.sources.some(s => s.type !== 'seed' && s.node === cur) || (n.isReset && cur === 'GF');
      if (feeds) {
        result.add(n.id);
        queue.push(n.id);
      }
    }
  }
  return Array.from(result);
}

/** Group nodes for display: side -> rounds -> nodes. */
export function groupRounds(bracket: DoubleElimBracket, side: BracketSide): { round: number; name: string; nodes: DENode[] }[] {
  const rounds = new Map<number, DENode[]>();
  for (const n of bracket.nodes) {
    if (n.side !== side) continue;
    if (!rounds.has(n.round)) rounds.set(n.round, []);
    rounds.get(n.round)!.push(n);
  }
  return Array.from(rounds.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([round, nodes]) => ({ round, name: nodes[0].name, nodes: nodes.sort((a, b) => a.index - b.index) }));
}

export function isDoubleElimBracket(value: unknown): value is DoubleElimBracket {
  return !!value && typeof value === 'object' && (value as { format?: string }).format === 'double_elimination';
}
