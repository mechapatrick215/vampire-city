export type Color = 'green' | 'amber' | 'red';

export type SpecialKind = 'watchtower' | 'temple' | 'apothecary' | 'trainingyard' | 'library';
export type BuildingKind = SpecialKind | 'dwelling' | 'dock' | 'townhall' | 'forestedge';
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

export type QuestType = 'minutes' | 'long' | 'days' | 'weight' | 'reading' | 'clean' | 'scripture' | 'strain';

/** Who hands out a quest. */
export type GiverId = 'captain' | 'mayor' | 'watch' | 'scholar' | 'herbalist' | 'priest' | 'guard';

export interface QuestOffer {
  type: QuestType;
  /** Index into the target ladder for this quest type. */
  level: number;
  /** Missing in older saves: the captain. */
  giver?: GiverId;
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
}
