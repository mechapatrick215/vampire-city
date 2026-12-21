export type Color = 'green' | 'amber' | 'red';

/** How the villagers feel, set by the colour of the last 7 moons. */
export type Morale = 'high' | 'medium' | 'low';

export type SpecialKind = 'watchtower' | 'temple' | 'apothecary' | 'trainingyard' | 'library';
/** Buildings that give some villagers a second trade (and its own sprite): the specials, the Mine and the Prospector's Outpost. */
export type RoleKind = SpecialKind | 'mine' | 'outpost';
/** Everyone who walks the town map: villagers with a trade, plus the Coven's witches, who aren't villagers. */
export type CrowdKind = RoleKind | 'coven';
/** Buildings that stay standing whatever happens (no disuse, no ruin, survive a fall) and don't count as specials. */
export type LastingKind = 'mine' | 'coven' | 'outpost';
export type BuildingKind = SpecialKind | 'dwelling' | LastingKind | 'dock' | 'townhall' | 'forestedge';
/** Anything the build menu can raise. */
export type BuildKind = SpecialKind | 'dwelling' | LastingKind;
export type BuildingStatus = 'active' | 'disused' | 'ruin';

export interface Building {
  id: string;
  kind: BuildingKind;
  status: BuildingStatus;
  /** Dwellings come in three looks. */
  variant?: 'a' | 'b' | 'c';
  /** Where it sits on the town map. */
  slot: number;
}

export interface Town {
  population: number;
  gold: number;
  vampires: number;
  /** Red nights counted while vampires are still hidden. The third one reveals them. */
  redWarnings: number;
  vampiresRevealed: boolean;
  greenStreak: number;
  buildings: Building[];
  fallCount: number;
  /** Colour of the most recent night, for the look of the Forest Edge. */
  lastColor: Color | null;
  /** Endgame resource from mine quests. Lost in a fall. Missing in older saves (0). */
  azurite?: number;
  /** The named villagers, one per head of population. Missing in older saves until the game next opens. */
  roster?: Villager[];
  /** Everyone the vampires have taken, oldest first. Kept through a fall. */
  lost?: LostVillager[];
  /** Id for the next villager to arrive. */
  nextVillagerId?: number;
  /** True once arrival dates were checked against the town's history (saves that got their roster late). */
  rosterDated?: boolean;
  /** Colours of the last 7 nights, oldest first. Kept through a fall. Missing in older saves until the game next opens. */
  moons?: Color[];
  /** Missing in older saves until the game next opens. Kept through a fall. */
  morale?: Morale;
}

export interface Villager {
  id: number;
  name: string;
  female: boolean;
  /** Their own trade. A second trade from a special building is worked out from the town, not saved. */
  job: string;
  /** Local date they arrived. */
  arrived: string;
  /** Their two story sentences, as "category:index". Missing in older saves until the game next opens. */
  story?: string[];
}

/** A villager named in the morning recap. */
export interface RecapVillager {
  name: string;
  job: string;
}

export interface LostVillager {
  name: string;
  /** Their trade when they were taken, e.g. "Farmer and watchman". */
  job: string;
  arrived: string;
  died: string;
}

/** A WHOOP sleep, normalized by the backend. */
export interface SleepRecord {
  id: string;
  start: string;
  end: string;
  tzOffset: string;
  nap: boolean;
  scored: boolean;
  performance: number | null;
  /** WHOOP recovery score (0-100) for the morning this sleep ended. Missing when WHOOP won't share it. */
  recovery?: number | null;
  /** Made with the debug panel, not WHOOP. */
  debug?: boolean;
}

/** A WHOOP workout, normalized by the backend. */
export interface WorkoutRecord {
  id: string;
  start: string;
  end: string;
  tzOffset: string;
  sport: string;
  /** WHOOP strain (0-21), once WHOOP has scored the workout. */
  strain?: number | null;
  debug?: boolean;
}

export interface WorkoutLog {
  id: string;
  date: string;
  minutes: number;
  gold: number;
  sport: string;
  strain?: number;
  debug?: boolean;
}

/** WHOOP body measurement: the height and weight last entered in the WHOOP app. */
export interface BodyRecord {
  heightM: number;
  weightKg: number;
}

export type RuleKey =
  | 'sleep-color'
  | 'growth'
  | 'cap'
  | 'warnings'
  | 'vampire-arrival'
  | 'vampire-losses'
  | 'vampire-removal'
  | 'gold'
  | 'sunday'
  | 'disuse'
  | 'dwelling-disuse'
  | 'fall'
  | 'watchtower'
  | 'temple'
  | 'apothecary'
  | 'trainingyard'
  | 'quests'
  | 'recovery'
  | 'mine'
  | 'azurite'
  | 'recruit'
  | 'coven'
  | 'witches'
  | 'outpost'
  | 'records'
  | 'morale'
  | 'no-record';

export interface RecapEvent {
  text: string;
  rule?: RuleKey;
  tone?: 'good' | 'bad' | 'warn' | 'info';
}

export interface Recap {
  id: string;
  /** Local date the night ended (the morning). */
  date: string;
  sleepId?: string;
  performance?: number;
  color?: Color;
  workoutMinutes: number;
  goldEarned: number;
  popBefore: number;
  popAfter: number;
  vampBefore: number;
  vampAfter: number;
  /** Vampires shown as "?" while still hidden. */
  vampiresHidden: boolean;
  events: RecapEvent[];
  dialogue: string;
  /** Who says the morning line: the captain, or the mayor while the ship is away. Missing: the captain. */
  speaker?: GiverId;
  /** The villagers the vampires took that night. Missing in older recaps. */
  taken?: LostVillager[];
  /** Villagers who left town in the night because morale was low. */
  left?: RecapVillager[];
  /** Villagers who arrived in the morning because morale was high. */
  joined?: RecapVillager[];
  seen: boolean;
  debug?: boolean;
}

export interface NightLog {
  sleepId: string;
  date: string;
  /** Seed for the night's dice: the date (plus a counter for debug nights). */
  seedKey: string;
  performance: number;
  color: Color;
  debug?: boolean;
  /** The town just before this night, kept for the replay tool (last few nights only). */
  townBefore?: Town;
}

/** `clean` is the retired Apothecary quest, kept so older saves still read. `mine` combines two building quests. */
export type QuestType = 'minutes' | 'long' | 'days' | 'weight' | 'reading' | 'clean' | 'recovery' | 'scripture' | 'strain' | 'mine';

/** Who hands out a quest. */
export type GiverId = 'captain' | 'mayor' | 'watch' | 'scholar' | 'herbalist' | 'priest' | 'guard' | 'otho' | 'witch';

export interface QuestOffer {
  type: QuestType;
  /** Index into the target ladder for this quest type. */
  level: number;
  /** Missing in older saves: the captain. */
  giver?: GiverId;
  /** Mine quests: the two building quests combined. */
  parts?: QuestType[];
}

/** One half of a mine quest, tracked like a quest of its own. */
export interface QuestPart {
  type: QuestType;
  target: number;
  startWeightKg?: number;
  checkins?: Record<string, boolean>;
}

export interface ActiveQuest extends QuestOffer {
  weekStart: string;
  target: number;
  reward: number;
  startedOn: string;
  auto?: boolean;
  /** Weight quests: WHOOP weight when the quest started. */
  startWeightKg?: number;
  /** Habit quests: the player's yes/no answer per day (date of the day or night asked about). */
  checkins?: Record<string, boolean>;
  /** Mine quests: each part with its own target and answers. */
  partQuests?: QuestPart[];
}

export interface QuestResult {
  weekStart: string;
  type: QuestType;
  target: number;
  reward: number;
  progress: number;
  paid: number;
  outcome: 'complete' | 'partial' | 'failed' | 'abandoned';
  giver?: GiverId;
  /** Azurite paid by a mine quest. */
  azurite?: number;
}

export interface QuestBoard {
  weekStart: string;
  offers: QuestOffer[];
  rerolled: boolean;
  active: ActiveQuest | null;
  abandonedOn: string | null;
  /** Highest unlocked level per quest type. Finishing a quest unlocks the next one. Missing types are level 0. */
  unlocked: Partial<Record<QuestType, number>>;
  history: QuestResult[];
  /** The day the mayor starts handing out quests too (the day after the second completed quest). */
  mayorFrom?: string;
}

/** A building change the villagers talk about on the day `showOn`. */
export interface TownNews {
  kind: BuildingKind;
  change: 'built' | 'disused' | 'restored';
  showOn: string;
}

export interface GameState {
  version: 1;
  startedAt: string;
  town: Town;
  nights: NightLog[];
  workouts: WorkoutLog[];
  processedSleepIds: string[];
  recaps: Recap[];
  board: QuestBoard;
  codex: string[];
  dialogueSeen: string[];
  /** Gold and minutes credited since the last morning recap. */
  pending: { minutes: number; gold: number; events: RecapEvent[] };
  lastSyncAt: string | null;
  nextId: number;
  /** Recent building changes, for the villagers' comments. Missing in older saves. */
  news?: TownNews[];
  /** Latest WHOOP height and weight. Missing until WHOOP shares it. */
  body?: BodyRecord | null;
  /** True when the last sync could not read body measurements (the WHOOP sign-in predates that permission). */
  bodyUnavailable?: boolean;
  /** WHOOP recovery score per morning (local date the sleep ended). Missing in older saves. */
  recoveries?: Record<string, number>;
  /** True when the last sync could not read recovery (the WHOOP sign-in predates that permission). */
  recoveryUnavailable?: boolean;
  /** Questgiver pop-ups: who introduces themselves on which day. Missing in older saves. */
  intros?: GiverIntro[];
  /** The day Otho arrived (the morning after the town was complete). Missing until then. */
  othoFrom?: string;
  /** Settlers the mayor paid for: the ship is away until they arrive. Missing or null when no ship is out. */
  recruit?: Recruit | null;
  /** The day the witch came (the first time the town dropped below 80 villagers): the Coven can be built from then on. */
  covenFrom?: string;
  /** The day Otho announced the azurite in the hills (the first time the town reached 120): the Prospector's Outpost can be built. */
  prospectFrom?: string;
  /** The last day the prospectors went out, so days missed while the app was closed are still rolled. */
  prospectedThrough?: string;
  /** Witches out hunting vampires. Missing or null when none are out. */
  witches?: WitchHunt | null;
  /** The village's name, asked on first launch (and once from older saves). */
  villageName?: string;
  /** Records across the whole game, falls included. Missing in older saves until the game next opens. */
  records?: VillageRecords;
  /** The morale splash screen: shown once, the next time the app opens after morale changes. */
  moraleNews?: MoraleNews | null;
  /** Azurite the ship took to the mainland to sell: the ship is away until it comes back with the gold. */
  sale?: AzuriteSale | null;
  /** The first day the town had azurite: selling it by ship is offered from then on. */
  azuriteFrom?: string;
  /** The ship-returns cutscene: shown once, the next time the app opens after the ship comes back. */
  shipNews?: ShipNews | null;
  /** The vampire cutscene: shown once, the next time the app opens after vampires appear (from none) or are all gone. */
  vampireNews?: VampireNews | null;
}

export interface VampireNews {
  /** appear: the first vampire, or the first after the town was free of them. gone: the last one was destroyed or driven out. */
  kind: 'appear' | 'gone';
  /** The morning it happened. */
  date: string;
  seen: boolean;
}

export interface AzuriteSale {
  paidOn: string;
  /** The morning the ship comes back with the gold. */
  arrivesOn: string;
  azurite: number;
  gold: number;
}

export interface ShipNews {
  kind: 'recruit' | 'sale';
  /** The morning the ship came back. */
  date: string;
  seen: boolean;
  heading: string;
  /** The captain's words. */
  lines: string[];
  /** What came of it, e.g. "+10 villagers". */
  gain: string;
  /** Recruits: did anyone move in? Their first day in town gets the villagers talking. */
  newFaces?: boolean;
  /** Sales: azurite sent and gold brought back. */
  azurite?: number;
  gold?: number;
}

export interface WitchHunt {
  paidOn: string;
  /** The morning the witches come back with the result. */
  returnsOn: string;
  paidWith: 'gold' | 'azurite';
}

export interface VillageRecords {
  maxVillagers: number;
  /** Fewest villagers the town has had (a fall itself doesn't count: the new settlers land at once). */
  minVillagers: number;
  maxVampires: number;
}

export interface MoraleNews {
  from: Morale;
  to: Morale;
  /** The morning it changed. */
  date: string;
  seen: boolean;
}

export interface Recruit {
  paidOn: string;
  /** The morning the ship comes back with the settlers. */
  arrivesOn: string;
  count: number;
}

export interface GiverIntro {
  giver: GiverId;
  showOn: string;
  seen: boolean;
  /** Pop-ups that can happen more than once (the captain's ship coming back) carry their own words. */
  heading?: string;
  lines?: string[];
}
