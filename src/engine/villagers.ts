import { RULES } from './rules';
import type { SpecialKind, Town } from './types';

/** The villager type each special building brings to town. Visual only. */
export const ROLES: Record<SpecialKind, { name: string; plural: string; sheet: string; file: string }> = {
  temple: { name: 'Priest', plural: 'priests', sheet: 'vc_sprite_priests_sheet', file: 'priest' },
  trainingyard: { name: 'Fighter', plural: 'fighters', sheet: 'vc_sprite_fighters_sheet', file: 'fighter' },
  watchtower: { name: 'Watchman', plural: 'watchmen', sheet: 'vc_sprite_watchmen_sheet', file: 'watchman' },
  library: { name: 'Scholar', plural: 'scholars', sheet: 'vc_sprite_scholars_sheet', file: 'scholar' },
  apothecary: { name: 'Herbalist', plural: 'herbalists', sheet: 'vc_sprite_herbalists_sheet', file: 'herbalist' },
};

/** How many villagers walk around the town map: about one per 8 people, at least one, at most 24. */
export function crowdSize(population: number): number {
  return Math.min(24, Math.max(population > 0 ? 1 : 0, Math.round(population / 8)));
}

const ORDER: SpecialKind[] = ['temple', 'trainingyard', 'watchtower', 'library', 'apothecary'];

/**
 * Which of the `shown` villager sprites wear a role, one entry per sprite (null = ordinary villager).
 * Each active special building takes a share of the crowd (at least one); disused buildings and ruins bring none.
 * Ordinary villagers always stay at least half of the crowd.
 */
export function villagerRoles(town: Town, shown: number): (SpecialKind | null)[] {
  const active = ORDER.filter((k) => town.buildings.some((b) => b.kind === k && b.status === 'active'));
  const out: (SpecialKind | null)[] = Array(shown).fill(null);
  if (!active.length || shown < 2) return out;
  let budget = Math.floor(shown / 2);
  const each = Math.max(1, Math.round(shown * RULES.roleShare));
  // Hand them out round-robin so every building gets its fair turn when the crowd is small.
  const counts = active.map(() => 0);
  for (let round = 0; round < each && budget > 0; round++) {
    for (let i = 0; i < active.length && budget > 0; i++) {
      counts[i]++;
      budget--;
    }
  }
  // Spread them through the crowd rather than bunching at the start.
  const slots = Array.from({ length: shown }, (_, i) => i).sort((a, b) => ((a * 7) % shown) - ((b * 7) % shown));
  let next = 0;
  active.forEach((k, i) => {
    for (let c = 0; c < counts[i]; c++) out[slots[next++]] = k;
  });
  return out;
}
