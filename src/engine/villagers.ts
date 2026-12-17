import { RULES } from './rules';
import type { CrowdKind, RoleKind, Town } from './types';

/** The villager type each special building (and the Prospector's Outpost) brings to town, and the Coven's witches. */
export const ROLES: Record<CrowdKind, { name: string; plural: string; sheet: string; file: string }> = {
  temple: { name: 'Priest', plural: 'priests', sheet: 'vc_sprite_priests_sheet', file: 'priest' },
  trainingyard: { name: 'Fighter', plural: 'fighters', sheet: 'vc_sprite_fighters_sheet', file: 'fighter' },
  watchtower: { name: 'Watchman', plural: 'watchmen', sheet: 'vc_sprite_watchmen_sheet', file: 'watchman' },
  library: { name: 'Scholar', plural: 'scholars', sheet: 'vc_sprite_scholars_sheet', file: 'scholar' },
  apothecary: { name: 'Herbalist', plural: 'herbalists', sheet: 'vc_sprite_herbalists_sheet', file: 'herbalist' },
  mine: { name: 'Miner', plural: 'miners', sheet: 'vc_sprite_miners_sheet', file: 'miner' },
  outpost: { name: 'Prospector', plural: 'prospectors', sheet: 'vc_sprite_prospectors_sheet', file: 'prospector' },
  coven: { name: 'Witch', plural: 'witches', sheet: 'vc_sprite_witches_sheet', file: 'witch' },
};

/** Witches walking the town once the Coven stands. They are not villagers: not counted, not on the roster. */
export const COVEN_WITCHES = 3;

/** How many villagers walk around the town map: about one per 8 people, at least one, at most 24. */
export function crowdSize(population: number): number {
  return Math.min(24, Math.max(population > 0 ? 1 : 0, Math.round(population / 8)));
}

const ORDER: RoleKind[] = ['temple', 'trainingyard', 'watchtower', 'library', 'apothecary', 'mine', 'outpost'];

/**
 * Which of the `shown` villager sprites wear a role, one entry per sprite (null = ordinary villager).
 * Each active special building (and the Mine and the Prospector's Outpost) takes a share of the crowd (at least one); disused buildings and ruins bring none.
 * Ordinary villagers always stay at least half of the crowd.
 */
export function villagerRoles(town: Town, shown: number): (RoleKind | null)[] {
  const active = ORDER.filter((k) => town.buildings.some((b) => b.kind === k && b.status === 'active'));
  const out: (RoleKind | null)[] = Array(shown).fill(null);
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

/** The whole crowd on the town map: the villagers shown (see villagerRoles), then the Coven's witches, if it stands. */
export function crowdRoles(town: Town, shown: number): (CrowdKind | null)[] {
  const out: (CrowdKind | null)[] = villagerRoles(town, shown);
  if (town.buildings.some((b) => b.kind === 'coven' && b.status === 'active')) for (let i = 0; i < COVEN_WITCHES; i++) out.push('coven');
  return out;
}
