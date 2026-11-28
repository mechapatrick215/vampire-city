import type { BuildingKind, Color, QuestType, SpecialKind } from './types';

/** All the numbers from the design doc in one place, so they are easy to tune later. */
export const RULES = {
  startPopulation: 100,
  perDwellingCap: 50,
  buildCost: 75,
  restoreCost: 40,
  goldPerMinute: 1,
  greenGrowth: 2,
  greenThreshold: 85,
  amberThreshold: 70,
  warningsBeforeVampires: 3,
  disuseRatio: 15,
  disuseChance: 0.5,
  watchtowerChance: 0.25,
  templeChance: 0.5,
  apothecaryBonus: 0.25,
  trainingYardBonus: 0.2,
  rerollCost: 10,
  partialAt: 0.5,
  partialPays: 0.33,
  questDayMinutes: 15,
  /** Share of the villagers shown in town that work at each active special building (priests, fighters ...). */
  roleShare: 0.12,
};

export function colorFor(performance: number): Color {
  if (performance >= RULES.greenThreshold) return 'green';
  if (performance >= RULES.amberThreshold) return 'amber';
  return 'red';
}

export const SPECIALS: SpecialKind[] = ['watchtower', 'temple', 'apothecary', 'trainingyard', 'library'];

export const BUILDING_INFO: Record<BuildingKind, { name: string; effect: string }> = {
  watchtower: { name: 'Watchtower', effect: '25% chance to halve vampire losses on a bad night.' },
  temple: { name: 'Temple', effect: '50% chance a red night counts as amber for vampires.' },
  apothecary: { name: 'Apothecary', effect: '+25 points to every green-night vampire removal chance.' },
  trainingyard: { name: 'Training Yard', effect: '+20% gold on weekly quest rewards.' },
  library: { name: 'Library', effect: 'Unlocks codex pages on mechanics and lore.' },
  dwelling: { name: 'Dwelling', effect: 'Room for 50 more villagers.' },
  dock: { name: 'Dock', effect: 'Where the settlers landed.' },
  townhall: { name: 'Town Hall', effect: 'The heart of the settlement.' },
  forestedge: { name: 'Forest Edge', effect: 'The dark woods. Watch it after bad nights.' },
};

export const QUEST_LADDERS: Record<QuestType, { targets: number[]; baseReward: number; name: string; unit: string }> = {
  minutes: { targets: [150, 180, 210, 240, 270, 300], baseReward: 60, name: 'Workout minutes', unit: 'minutes total' },
  long: { targets: [45, 60, 75, 90, 105, 120], baseReward: 40, name: 'Long session', unit: 'minute single workout' },
  days: { targets: [4, 5, 6], baseReward: 50, name: 'Workout days', unit: 'days with 15+ minutes' },
};

export function questTarget(type: QuestType, level: number): number {
  const t = QUEST_LADDERS[type].targets;
  return t[Math.max(0, Math.min(level, t.length - 1))];
}

/** Rewards grow by the same ratio as the target. */
export function questReward(type: QuestType, level: number): number {
  const l = QUEST_LADDERS[type];
  return Math.round((l.baseReward * questTarget(type, level)) / l.targets[0]);
}

export function questLabel(type: QuestType, target: number): string {
  if (type === 'minutes') return `${target} workout minutes this week`;
  if (type === 'long') return `One workout of ${target}+ minutes`;
  return `Work out on ${target} of the 6 days (15+ min)`;
}
