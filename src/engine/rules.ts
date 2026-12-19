import type { BuildingKind, BuildKind, Color, LastingKind, QuestType, SpecialKind } from './types';
import { device, recoveryValue, strainValue } from './device';

/** All the numbers from the design doc in one place, so they are easy to tune later. */
export const RULES = {
  startPopulation: 100,
  perDwellingCap: 50,
  /** Gold to build each kind of building. */
  buildCosts: { library: 50, watchtower: 75, dwelling: 100, trainingyard: 125, apothecary: 125, temple: 150, mine: 250, coven: 150, outpost: 100 } as Record<BuildKind, number>,
  /** Villagers needed per special building in use: the Nth needs N times this. Reopening a disused one needs room too; ruins don't. */
  popPerSpecial: 30,
  /** Villagers needed before the Mine can be raised. */
  minePopulation: 200,
  /** You may own this many dwellings more than your population needs. */
  spareDwellings: 1,
  restoreCost: 40,
  /** Workout minutes per gold coin, rounded down per workout. */
  minutesPerGold: 2,
  /** Weight quests are offered only at this BMI or above. */
  overweightBmi: 25,
  /** Workouts needed for the Barracks strain quest. */
  strainWorkouts: 3,
  /** Green morning: WHOOP recovery of 67% or more, or Garmin Body Battery on waking of 70 or more. See device.ts. */
  get greenRecovery() {
    return device().greenRecovery;
  },
  /** Completed quests before the mayor starts handing out quests too. */
  mayorAfterQuests: 2,
  /** The mayor's recruiting drive: gold paid, settlers brought, days the ship is away. */
  recruitCost: 100,
  recruitCount: 10,
  recruitDays: 7,
  /** Recruiting costs this much once the Coven stands: settlers are wary of witches. */
  recruitCostWithCoven: 200,
  /** Selling azurite on the mainland: gold per stone, days the ship is away. */
  azuriteGold: 200,
  saleDays: 7,
  /** The town map gives way to the map of the whole region once the town has had this many villagers. */
  regionAt: 120,
  /** The witch comes the first time the town drops below this many villagers. */
  covenBelow: 80,
  /** Otho announces the azurite in the hills the first time the town reaches this many villagers. */
  prospectAt: 120,
  /** Hiring witches: price in gold or azurite, days away, success chance for each, and the critical hit. */
  witchGold: 100,
  witchAzurite: 1,
  witchDays: 2,
  witchChanceGold: 0.5,
  witchChanceAzurite: 0.75,
  witchCritChance: 0.1,
  /** Chance each day that the prospectors come back with 1 azurite. */
  prospectChance: 0.1,
  greenGrowth: 2,
  /** Each night with low morale may see villagers leave; each morning with high morale may see newcomers. */
  moraleChance: 0.25,
  moraleMaxPeople: 5,
  /** Night colour cut-offs for the sleep number (WHOOP sleep performance or Garmin sleep score). See device.ts. */
  get greenThreshold() {
    return device().sleepGreen;
  },
  get amberThreshold() {
    return device().sleepAmber;
  },
  warningsBeforeVampires: 3,
  disuseRatio: 15,
  disuseChance: 0.5,
  watchtowerChance: 0.25,
  templeChance: 0.5,
  apothecaryBonus: 0.25,
  /** Barracks bonus on quest gold (mine quests pay azurite and get none). */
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

export function buildCost(kind: BuildKind): number {
  return RULES.buildCosts[kind];
}


/** Gold for one workout: 1 per 2 minutes, rounded down. Every day counts, Sunday included. */
export function goldFor(minutes: number): number {
  return Math.floor(minutes / RULES.minutesPerGold);
}

/** Buildings that never fall into disuse or ruin and don't count toward the 30-villagers-per-special rule. */
export const LASTING: LastingKind[] = ['mine', 'coven', 'outpost'];
export const isLasting = (k: string): k is LastingKind => (LASTING as string[]).includes(k);

export const SPECIALS: SpecialKind[] = ['watchtower', 'temple', 'apothecary', 'trainingyard', 'library'];

/** Buildings the player can shutter from the Town map (and reopen for 40 gold). Not the Mine, dwellings or the starting buildings. */
export const SHUTTERABLE: BuildingKind[] = [...SPECIALS, 'coven', 'outpost'];
export const canShutterKind = (k: BuildingKind) => SHUTTERABLE.includes(k);

export const BUILDING_INFO: Record<BuildingKind, { name: string; effect: string }> = {
  watchtower: { name: 'Watchtower', effect: '25% chance to halve vampire losses on a bad night. Offers weight-loss quests.' },
  temple: { name: 'Temple', effect: '50% chance a red night counts as amber for vampires. Offers holy-book quests.' },
  apothecary: { name: 'Apothecary', effect: '+25 points to every green-night vampire removal chance. Offers green-recovery quests.' },
  trainingyard: { name: 'Barracks', effect: '+20% gold on weekly quest rewards. Offers hard-training quests.' },
  library: { name: 'Library', effect: 'Unlocks codex pages on mechanics and lore. Offers reading quests.' },
  mine: { name: 'Mine', effect: 'The old azurite mine. Never falls into disuse and survives a fall. Otho offers mine quests that pay azurite.' },
  coven: {
    name: 'Witch’s Coven',
    effect: 'Hire witches to hunt vampires, for gold or azurite. Settlers are wary of witches: recruiting costs 200 gold. Never falls into disuse on its own and survives a fall.',
  },
  outpost: {
    name: 'Prospector’s Outpost',
    effect: 'Prospectors search the hills: each day a 10% chance they bring back 1 azurite. Never falls into disuse on its own and survives a fall.',
  },
  dwelling: { name: 'Dwelling', effect: 'Room for 50 more villagers. You can build one more than your villagers need.' },
  dock: { name: 'Dock', effect: 'Where the settlers landed, and where Captain Hargrave’s ship ties up.' },
  townhall: { name: 'Town Hall', effect: 'The heart of the settlement.' },
  forestedge: { name: 'Forest Edge', effect: 'The dark woods. Watch it after bad nights.' },
};

/** Where each quest comes from: the default board, or a special building. */
export type QuestSource = 'default' | SpecialKind | 'mine';

export interface QuestInfo {
  name: string;
  source: QuestSource;
  /** One target per level. */
  targets: number[];
  /** Gold per level. */
  rewards: number[];
}

const DEFAULT_REWARDS = [20, 30, 40, 50, 60, 70];
const SPECIAL_REWARDS = [25, 40, 55];

export const QUESTS: Record<QuestType, QuestInfo> = {
  minutes: { name: 'Workout minutes', source: 'default', targets: [150, 180, 210, 240, 270, 300], rewards: DEFAULT_REWARDS },
  long: { name: 'Long session', source: 'default', targets: [45, 60, 75, 90, 105, 120], rewards: DEFAULT_REWARDS },
  days: { name: 'Workout days', source: 'default', targets: [4, 5, 6], rewards: DEFAULT_REWARDS },
  /** Pounds lost over the week. */
  weight: { name: 'Lighter on your feet', source: 'watchtower', targets: [0.4, 0.7, 1.0], rewards: SPECIAL_REWARDS },
  /** Nights read before bed, Sunday to Saturday night. */
  reading: { name: 'Reading before bed', source: 'library', targets: [4, 5, 6], rewards: SPECIAL_REWARDS },
  /** Retired: days eaten clean. Kept so quests in older saves still finish. */
  clean: { name: 'Eating clean', source: 'apothecary', targets: [4, 5, 6], rewards: SPECIAL_REWARDS },
  /** Mornings with a green recovery (WHOOP 67%+, Garmin Body Battery 70+), Sunday to Saturday. */
  recovery: { name: 'Green mornings', source: 'apothecary', targets: [4, 5, 6], rewards: SPECIAL_REWARDS },
  /** Days studying the holy books, Sunday to Saturday. */
  scripture: { name: 'The holy books', source: 'temple', targets: [4, 5, 6], rewards: SPECIAL_REWARDS },
  /** Minimum strain (WHOOP) or Training Effect (Garmin) of each of 3 workouts. */
  strain: {
    name: 'Hard training',
    source: 'trainingyard',
    get targets() {
      return device().strainTargets;
    },
    rewards: SPECIAL_REWARDS,
  },
  /** Two building quests at once. Target = mine level (1-3); reward is azurite, not gold. */
  mine: { name: 'Mine quest', source: 'mine', targets: [1, 2, 3], rewards: [1, 2, 3] },
};

/** Kept for older code paths: same data as QUESTS. */
export const QUEST_LADDERS = QUESTS;

export const DEFAULT_QUESTS: QuestType[] = ['minutes', 'long', 'days'];
/** The quest each special building offers while it is active. */
export const BUILDING_QUEST: Record<SpecialKind, QuestType> = {
  watchtower: 'weight',
  library: 'reading',
  apothecary: 'recovery',
  temple: 'scripture',
  trainingyard: 'strain',
};

/** Habit quests: the player answers yes or no each morning about the day or night before. */
export const HABIT_QUESTS: QuestType[] = ['reading', 'clean', 'scripture'];
export const isHabit = (t: QuestType) => HABIT_QUESTS.includes(t);

/** The morning question for a habit quest, about yesterday. */
export const HABIT_QUESTION: Partial<Record<QuestType, string>> = {
  reading: 'Did you read before bed last night?',
  clean: 'Did you eat clean yesterday?',
  scripture: 'Did you study the holy books yesterday?',
};

export function questLevels(type: QuestType): number {
  return QUESTS[type].targets.length;
}

export function questTarget(type: QuestType, level: number): number {
  const t = QUESTS[type].targets;
  return t[Math.max(0, Math.min(level, t.length - 1))];
}

export function questReward(type: QuestType, level: number): number {
  const r = QUESTS[type].rewards;
  return r[Math.max(0, Math.min(level, questLevels(type) - 1, r.length - 1))];
}

/** Gold with the Barracks bonus applied, when the Barracks is active. Mine quests pay azurite, so they get none. */
export function withBarracks(gold: number, type: QuestType, barracks: boolean): number {
  return barracks && type !== 'mine' ? Math.round(gold * (1 + RULES.trainingYardBonus)) : gold;
}

/** Building quests a mine quest can combine. */
export const MINE_PARTS: QuestType[] = ['reading', 'weight', 'strain', 'recovery', 'scripture'];

/** Label for a whole offer or quest; mine quests list both parts. */
export function offerLabel(q: { type: QuestType; level: number; parts?: QuestType[] }): string {
  if (q.type === 'mine' && q.parts) return q.parts.map((p) => questLabel(p, questTarget(p, q.level))).join(' AND ');
  return questLabel(q.type, questTarget(q.type, q.level));
}

export function questLabel(type: QuestType, target: number): string {
  switch (type) {
    case 'minutes':
      return `${target} workout minutes this week`;
    case 'long':
      return `One workout of ${target}+ minutes`;
    case 'days':
      return `Work out on ${target} of the 7 days (15+ min)`;
    case 'weight':
      return `Lose ${target.toFixed(1)} lb this week`;
    case 'reading':
      return `Read before bed on ${target} of 7 nights`;
    case 'clean':
      return `Eat clean on ${target} of 7 days`;
    case 'recovery':
      return `Green ${device().name} ${device().recoveryName} (${recoveryValue(RULES.greenRecovery)}+) on ${target} of 7 mornings`;
    case 'mine':
      return `Two building quests at mine level ${target}`;
    case 'scripture':
      return `Study the holy books on ${target} of 7 days`;
    case 'strain':
      return `${RULES.strainWorkouts} workouts of ${strainValue(target)}+ ${device().strainName}`;
  }
}

/** Body mass index from height (m) and weight (kg). */
export function bmi(heightM: number, weightKg: number): number {
  return weightKg / (heightM * heightM);
}

export const KG_TO_LB = 2.20462;
