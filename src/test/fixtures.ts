import { Match, Player } from '@/types';

export type RawPlayer = Pick<Player, 'id' | 'firstName' | 'lastName' | 'acronym' | 'status'>;

export const player = (id: string, status: 'active' | 'retired' = 'active'): RawPlayer => ({
  id, firstName: id.toUpperCase(), lastName: 'Test', acronym: id.toUpperCase().slice(0, 3), status,
});

export const players = (...ids: string[]) => ids.map(id => player(id));

let counter = 0;
/** match('a','b','c','d', 11, 5, '2026-07-01T12:00:00') -> team a+b vs team c+d (local time) */
export const match = (
  a: string, b: string, c: string, d: string,
  team1Score: number, team2Score: number,
  date: string,
  id = `m${++counter}`,
): Match => ({
  id,
  team1: [a, b],
  team2: [c, d],
  team1Score,
  team2Score,
  date: new Date(date).toISOString(),
  players: [a, b, c, d],
});

export const byId = <T extends { id: string }>(list: T[]): Record<string, T> =>
  Object.fromEntries(list.map(p => [p.id, p]));
