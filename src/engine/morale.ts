import type { Color, Morale } from './types';

/** How many nights of moons morale looks back over, and how many of one colour it takes to set it. */
export const MORALE_NIGHTS = 7;
export const MORALE_MAJORITY = 4;

export const MORALE_LABEL: Record<Morale, string> = { high: 'High', medium: 'Medium', low: 'Low' };

/**
 * Morale from the last 7 moons: 4 or more green is high, 4 or more amber is medium, 4 or more red is low.
 * With no colour at 4, morale stays where it was.
 */
export function moraleFor(moons: Color[], previous: Morale): Morale {
  const last = moons.slice(-MORALE_NIGHTS);
  const count = (c: Color) => last.filter((m) => m === c).length;
  if (count('green') >= MORALE_MAJORITY) return 'high';
  if (count('red') >= MORALE_MAJORITY) return 'low';
  if (count('amber') >= MORALE_MAJORITY) return 'medium';
  return previous;
}

/** Morale's rank, for telling a rise from a fall. */
export function moraleRank(m: Morale): number {
  return m === 'high' ? 2 : m === 'medium' ? 1 : 0;
}
