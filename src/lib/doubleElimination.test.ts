import { describe, it, expect } from 'vitest';
import {
  buildStructure,
  createDoubleElimBracket,
  recordResult,
  clearResult,
  playableNodes,
  dependentNodeIds,
  seedOrder,
  DoubleElimBracket,
} from './doubleElimination';

const teams = (n: number) => Array.from({ length: n }, (_, i) => `T${i + 1}`);

/** Play every open match, letting `pick` choose the winner, until the bracket stops changing. */
function playOut(b: DoubleElimBracket, pick: (t1: string, t2: string) => string): { bracket: DoubleElimBracket; played: number } {
  let played = 0;
  for (let guard = 0; guard < 200; guard++) {
    const open = playableNodes(b);
    if (open.length === 0) break;
    const n = open[0];
    b = recordResult(b, n.id, pick(n.team1!, n.team2!));
    played++;
  }
  return { bracket: b, played };
}

const lowerSeedWins = (a: string, b: string) => (Number(a.slice(1)) < Number(b.slice(1)) ? a : b);
const higherSeedWins = (a: string, b: string) => (Number(a.slice(1)) > Number(b.slice(1)) ? a : b);

/** Count losses per team from decided, non-bye nodes. */
function lossCounts(b: DoubleElimBracket): Map<string, number> {
  const m = new Map<string, number>();
  for (const n of b.nodes) if (n.decided && n.loser) m.set(n.loser, (m.get(n.loser) ?? 0) + 1);
  return m;
}

describe('seedOrder', () => {
  it('produces standard bracket positions', () => {
    expect(seedOrder(2)).toEqual([1, 2]);
    expect(seedOrder(4)).toEqual([1, 4, 2, 3]);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });
});

describe('buildStructure', () => {
  it.each([
    [2, 1, 0],
    [4, 3, 2],
    [8, 7, 6],
    [16, 15, 14],
  ])('%i teams: %i winners nodes, %i losers nodes', (n, w, l) => {
    const s = buildStructure(n, true);
    expect(s.filter(x => x.side === 'W')).toHaveLength(w);
    expect(s.filter(x => x.side === 'L')).toHaveLength(l);
    expect(s.filter(x => x.side === 'GF')).toHaveLength(2);
  });

  it('omits the reset final when disabled', () => {
    expect(buildStructure(4, false).filter(x => x.side === 'GF')).toHaveLength(1);
  });

  it('rejects fewer than 2 teams', () => {
    expect(() => buildStructure(1, true)).toThrow();
  });

  it('every non-seed source references an earlier node', () => {
    const s = buildStructure(16, true);
    const seen = new Set<string>();
    for (const node of s) {
      for (const src of node.sources) if (src.type !== 'seed') expect(seen.has(src.node)).toBe(true);
      seen.add(node.id);
    }
  });
});

describe('byes', () => {
  it('gives top seeds a bye in a 5-team bracket', () => {
    const b = createDoubleElimBracket(teams(5));
    const w1 = b.nodes.filter(n => n.side === 'W' && n.round === 1);
    const byes = w1.filter(n => n.isBye).map(n => n.winner).sort();
    expect(byes).toEqual(['T1', 'T2', 'T3']);
    // 4 vs 5 plays round 1; the bye winners 2 and 3 meet straight away in round 2
    expect(playableNodes(b).map(n => [n.team1, n.team2])).toEqual([['T4', 'T5'], ['T2', 'T3']]);
  });

  it('3 teams: seed 1 has a bye, losers bracket handles the empty slot', () => {
    let b = createDoubleElimBracket(teams(3), false);
    expect(playableNodes(b).map(n => n.id)).toEqual(['W1-1']);
    b = recordResult(b, 'W1-1', 'T2'); // T3 drops to LB
    // LB round 1 is a bye for T3; WB final T1 vs T2 is now playable
    expect(b.nodes.find(n => n.id === 'L1-0')!.isBye).toBe(true);
    expect(playableNodes(b).map(n => n.id)).toEqual(['W2-0']);
  });

  it.each([3, 5, 6, 7, 9, 12, 16])('%i teams: no bye ever produces a phantom match', n => {
    const { bracket } = playOut(createDoubleElimBracket(teams(n)), lowerSeedWins);
    for (const node of bracket.nodes) {
      if (node.decided && !node.isBye && !node.isVoid) {
        expect(node.team1).toBeTruthy();
        expect(node.team2).toBeTruthy();
      }
    }
  });
});

describe('full tournaments', () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 11, 16])('%i teams: favourite wins without reset, everyone else loses twice', n => {
    const { bracket, played } = playOut(createDoubleElimBracket(teams(n), true), lowerSeedWins);
    expect(bracket.champion).toBe('T1');
    // 2n-2 matches when the WB champion wins the grand final
    expect(played).toBe(2 * n - 2);
    const losses = lossCounts(bracket);
    for (const t of teams(n)) {
      if (t === 'T1') expect(losses.get(t) ?? 0).toBe(0);
      else expect(losses.get(t)).toBe(2);
    }
    expect(bracket.nodes.find(x => x.id === 'GF2')!.isVoid).toBe(true);
  });

  it('bracket reset is played when the losers bracket champion wins the grand final', () => {
    let b = createDoubleElimBracket(teams(4), true);
    // T1 wins the winners bracket, T2 comes through the losers bracket
    b = playUntil(b, 'GF', lowerSeedWins);
    const gf = b.nodes.find(n => n.id === 'GF')!;
    expect(gf.team1).toBe('T1');
    expect(gf.team2).toBe('T2');
    b = recordResult(b, 'GF', 'T2');
    expect(b.champion).toBeNull();
    const reset = b.nodes.find(n => n.id === 'GF2')!;
    expect(reset.ready && !reset.decided).toBe(true);
    b = recordResult(b, 'GF2', 'T2');
    expect(b.champion).toBe('T2');
  });

  it('without reset the grand final decides the champion', () => {
    let b = createDoubleElimBracket(teams(4), false);
    b = playUntil(b, 'GF', lowerSeedWins);
    b = recordResult(b, 'GF', 'T2');
    expect(b.champion).toBe('T2');
  });

  it('upsets: the losers bracket keeps every team alive until its second loss', () => {
    const { bracket } = playOut(createDoubleElimBracket(teams(8), true), higherSeedWins);
    expect(bracket.champion).toBe('T8');
    const losses = lossCounts(bracket);
    for (const t of teams(8)) if (t !== 'T8') expect(losses.get(t)).toBe(2);
  });

  it('2 teams: loser of the only WB match goes straight to the grand final', () => {
    let b = createDoubleElimBracket(teams(2), true);
    b = recordResult(b, 'W1-0', 'T1');
    const gf = b.nodes.find(n => n.id === 'GF')!;
    expect([gf.team1, gf.team2]).toEqual(['T1', 'T2']);
  });
});

describe('editing results', () => {
  it('changing an early result re-routes teams and drops stale downstream results', () => {
    let b = createDoubleElimBracket(teams(4), true);
    b = recordResult(b, 'W1-0', 'T1');
    b = recordResult(b, 'W1-1', 'T2');
    expect(b.nodes.find(n => n.id === 'L1-0')).toMatchObject({ team1: 'T4', team2: 'T3' });
    b = recordResult(b, 'L1-0', 'T3');
    // Change W1-0: T4 beats T1
    b = recordResult(b, 'W1-0', 'T4');
    const l1 = b.nodes.find(n => n.id === 'L1-0')!;
    expect([l1.team1, l1.team2]).toEqual(['T1', 'T3']);
    expect(l1.decided).toBe(false); // stale T3 result no longer applies
    expect(b.results['L1-0']).toBeUndefined();
  });

  it('clearResult re-opens a match', () => {
    let b = createDoubleElimBracket(teams(4));
    b = recordResult(b, 'W1-0', 'T1');
    b = clearResult(b, 'W1-0');
    expect(playableNodes(b).map(n => n.id)).toContain('W1-0');
  });

  it('rejects results for matches that are not ready or for wrong teams', () => {
    const b = createDoubleElimBracket(teams(4));
    expect(() => recordResult(b, 'W2-0', 'T1')).toThrow();
    expect(() => recordResult(b, 'W1-0', 'T2')).toThrow();
    expect(() => recordResult(b, 'nope', 'T1')).toThrow();
  });

  it('dependentNodeIds follows winner and loser paths', () => {
    const b = createDoubleElimBracket(teams(4));
    const deps = dependentNodeIds(b, 'W1-0');
    expect(deps).toEqual(expect.arrayContaining(['W2-0', 'L1-0', 'L2-0', 'GF', 'GF2']));
    expect(deps).not.toContain('W1-1');
  });
});

function playUntil(b: DoubleElimBracket, stopAt: string, pick: (a: string, c: string) => string): DoubleElimBracket {
  for (let guard = 0; guard < 100; guard++) {
    const open = playableNodes(b).filter(n => n.id !== stopAt);
    if (open.length === 0) break;
    b = recordResult(b, open[0].id, pick(open[0].team1!, open[0].team2!));
  }
  return b;
}
