// Unit tests for win probability and fair team splits (Vitest).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  expectedScore,
  teamRating,
  winProbability,
  potentialEloChange,
  marginOfVictoryMultiplier,
  splitsOfFour,
  combinations,
  rankBalancedSplits,
  toPercentages,
} from './winProbability';

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} !~ ${b}`);

test('equal ratings give 50/50', () => {
  close(expectedScore(1200, 1200), 0.5);
  const p = winProbability([1200, 1300], [1250, 1250]);
  close(p.team1, 0.5);
  close(p.team2, 0.5);
});

test('400 points difference gives 10:1 odds', () => {
  close(expectedScore(1600, 1200), 10 / 11);
  close(expectedScore(1200, 1600), 1 / 11);
});

test('team rating is the average, missing ELO counts as 1200', () => {
  assert.equal(teamRating([1100, 1300]), 1200);
  assert.equal(teamRating([undefined, 1400]), 1300);
  assert.equal(teamRating([]), 1200);
});

test('probabilities are symmetric and sum to 1', () => {
  const a = winProbability([1350, 1280], [1190, 1220]);
  const b = winProbability([1190, 1220], [1350, 1280]);
  close(a.team1 + a.team2, 1);
  close(a.team1, b.team2);
  assert.ok(a.team1 > 0.5);
});

test('potential ELO change matches the calculateStats formula (K=32)', () => {
  const c = potentialEloChange([1200, 1200], [1200, 1200]);
  close(c.team1.win, 16);
  close(c.team1.loss, -16);
  const d = potentialEloChange([1600, 1600], [1200, 1200]);
  close(d.team1.win, 32 / 11);
  close(d.team2.win, 32 * 10 / 11);
  close(d.team1.win + d.team2.loss, 0); // zero-sum
});

test('margin of victory multiplier', () => {
  assert.equal(marginOfVictoryMultiplier(11, 10), 1);
  assert.equal(marginOfVictoryMultiplier(11, 9), 1);
  close(marginOfVictoryMultiplier(11, 0), 1 + Math.pow(9 / 9, 2));
});

test('splitsOfFour returns the 3 distinct pairings', () => {
  const ps = ['a', 'b', 'c', 'd'].map((id) => ({ id, elo: 1200 }));
  const splits = splitsOfFour(ps);
  assert.equal(splits.length, 3);
  const keys = splits.map((s) => [s.team1.map((p) => p.id).join(''), s.team2.map((p) => p.id).join('')].sort().join('|'));
  assert.equal(new Set(keys).size, 3);
});

test('combinations', () => {
  assert.equal(combinations([1, 2, 3, 4, 5], 4).length, 5);
  assert.equal(combinations([1, 2, 3], 4).length, 0);
  assert.deepEqual(combinations([1, 2, 3], 2), [[1, 2], [1, 3], [2, 3]]);
});

test('rankBalancedSplits puts the strongest with the weakest', () => {
  const ps = [
    { id: 'top', elo: 1500 },
    { id: 'good', elo: 1350 },
    { id: 'mid', elo: 1250 },
    { id: 'low', elo: 1100 },
  ];
  const [best, ...rest] = rankBalancedSplits(ps);
  const topTeam = best.team1.some((p) => p.id === 'top') ? best.team1 : best.team2;
  assert.ok(topTeam.some((p) => p.id === 'low'));
  for (const s of rest) assert.ok(s.imbalance >= best.imbalance);
});

test('rankBalancedSplits with more than four players', () => {
  const ps = [1500, 1400, 1300, 1200, 1100, 1000].map((elo, i) => ({ id: `p${i}`, elo }));
  const ranked = rankBalancedSplits(ps, 100);
  assert.equal(ranked.length, 15 * 3); // C(6,4) groups x 3 splits
  for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i].imbalance >= ranked[i - 1].imbalance);
  close(ranked[0].imbalance, 0); // e.g. 1500+1000 vs 1400+1100
  assert.deepEqual(rankBalancedSplits(ps.slice(0, 3)), []);
});

test('toPercentages always sums to 100', () => {
  assert.deepEqual(toPercentages(0.5), [50, 50]);
  assert.deepEqual(toPercentages(0.534), [53, 47]);
  assert.deepEqual(toPercentages(0.995), [100, 0]);
});
