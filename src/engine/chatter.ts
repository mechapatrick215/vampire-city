import { BUILDING_INFO } from './rules';
import { addDays, dayOfWeek, DAY_NAMES } from './time';
import type { Rng } from './rng';
import type { BuildingKind, Color, GameState, RoleKind, TownNews } from './types';

/**
 * Villager comments on the Town screen. The lines themselves live in `src/content/villager-comments.md`;
 * this file reads that text and picks what to say.
 */

export type Speaker = 'villager' | 'priest' | 'fighter' | 'watchman' | 'scholar' | 'herbalist';
export type NewsChange = TownNews['change'];

export const SPEAKER_FOR: Record<RoleKind, Speaker> = {
  temple: 'priest',
  trainingyard: 'fighter',
  watchtower: 'watchman',
  library: 'scholar',
  apothecary: 'herbalist',
  // Miners and prospectors have no lines of their own yet: they talk like any villager.
  mine: 'villager',
  outpost: 'villager',
};

export const SPEAKERS: Speaker[] = ['villager', 'priest', 'fighter', 'watchman', 'scholar', 'herbalist'];
export const COLORS: Color[] = ['green', 'amber', 'red'];
export const NEWS: NewsChange[] = ['built', 'disused', 'restored'];

export interface CommentBook {
  /** `mood["green:watchman"]` and so on. */
  mood: Record<string, string[]>;
  sunday: string[];
  news: Record<NewsChange, string[]>;
  /** Talk about who is in town: the Coven's witches, the prospectors. */
  town: Record<TownTopic, string[]>;
  ship: Record<ShipTopic, string[]>;
}

/** Things in town the villagers talk about while they're there. */
export type TownTopic = 'witches' | 'prospectors';
export const TOWN_TOPICS: TownTopic[] = ['witches', 'prospectors'];

/** Talk about the recruiting voyage: `newcomers` while the ship is away for settlers, `arrivals` on the day they land. */
export type ShipTopic = 'newcomers' | 'arrivals';
export const SHIP_TOPICS: ShipTopic[] = ['newcomers', 'arrivals'];

/** Read the comments file: `## heading` starts a section, `- line` is a comment. Everything else is ignored. */
export function parseComments(text: string): CommentBook {
  const book: CommentBook = { mood: {}, sunday: [], news: { built: [], disused: [], restored: [] }, town: { witches: [], prospectors: [] }, ship: { newcomers: [], arrivals: [] } };
  let current: string[] | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const h = /^##\s+(.+)$/.exec(line);
    if (h) {
      const key = h[1].toLowerCase().replace(/\s+/g, '');
      const [color, speaker] = key.split(':');
      if (speaker && (COLORS as string[]).includes(color) && (SPEAKERS as string[]).includes(speaker)) current = book.mood[`${color}:${speaker}`] ??= [];
      else if (key === 'sunday') current = book.sunday;
      else if ((NEWS as string[]).includes(key)) current = book.news[key as NewsChange];
      else if ((TOWN_TOPICS as string[]).includes(key)) current = book.town[key as TownTopic];
      else if ((SHIP_TOPICS as string[]).includes(key)) current = book.ship[key as ShipTopic];
      else current = null;
      continue;
    }
    if (current && line.startsWith('- ')) {
      const said = line.slice(2).trim();
      if (said) current.push(said);
    }
  }
  return book;
}

/** How a building is named inside a comment. */
export function buildingWord(kind: BuildingKind): string {
  return kind === 'dwelling' ? 'dwelling' : BUILDING_INFO[kind].name;
}

/** Building news shown today: things built or restored yesterday, or that fell into disuse last night. */
export function newsFor(state: Pick<GameState, 'news'>, today: string): TownNews[] {
  return (state.news ?? []).filter((n) => n.showOn === today);
}

/** Record a building change, keeping only the last few. */
export function addNews(state: GameState, kind: BuildingKind, change: NewsChange, showOn: string): void {
  const list = (state.news ??= []);
  list.push({ kind, change, showOn });
  // keep the list short: only today's and later news matter
  while (list.length > 20) list.shift();
}

/** The day after `today`, when news of something built or restored today is talked about. */
export const nextDay = (today: string) => addDays(today, 1);

export interface ChatContext {
  color: Color;
  today: string;
  news: TownNews[];
  /** How many comments have been said since the Town screen opened. */
  count: number;
  /** Who is walking the town that the villagers might talk about. */
  topics?: TownTopic[];
  /** The ship is away fetching settlers: some comments look forward to them. */
  newcomers?: boolean;
  /** Settlers landed today: the first comment of the day welcomes the new faces. */
  arrivals?: boolean;
}

export interface Comment {
  text: string;
  /** Why this line was chosen, for tests and debugging. */
  kind: 'mood' | 'sunday' | NewsChange | TownTopic | ShipTopic;
}

/** On Sundays every other comment is about rest (the 1st, 3rd, 5th ...); the others are ordinary. */
/** Chance that a comment is building news, after the first one (the first is always news if there is any). */
export const NEWS_SHARE = 0.35;
/** Chance that a comment is about the witches or the prospectors, while they are in town. */
export const TOPIC_SHARE = 0.25;
/** Chance that a comment looks forward to the settlers, while the ship is away fetching them. */
export const NEWCOMER_SHARE = 0.25;

/**
 * Pick what a speaker says. `recent` holds lines said lately, which are avoided while others remain.
 */
export function pickComment(book: CommentBook, speaker: Speaker, ctx: ChatContext, rng: Rng, recent: string[] = []): Comment | null {
  const weekday = DAY_NAMES[dayOfWeek(ctx.today)];
  const fill = (line: string, kind?: BuildingKind) =>
    line.replace(/\{weekday\}/g, weekday).replace(/\{building\}/g, kind ? buildingWord(kind) : 'building');
  const choose = (lines: string[], kind?: BuildingKind) => {
    const filled = lines.map((l) => fill(l, kind));
    const fresh = filled.filter((l) => !recent.includes(l));
    const pool = fresh.length ? fresh : filled;
    return pool.length ? pool[Math.floor(rng() * pool.length)] : null;
  };

  if (ctx.arrivals && ctx.count === 0) {
    const line = choose(book.ship.arrivals);
    if (line) return { text: line, kind: 'arrivals' };
  }
  if (ctx.news.length && ((ctx.count === 0 && !ctx.arrivals) || rng() < NEWS_SHARE)) {
    const n = ctx.news[Math.floor(rng() * ctx.news.length)];
    const line = choose(book.news[n.change], n.kind);
    if (line) return { text: line, kind: n.change };
  }
  if (ctx.newcomers && rng() < NEWCOMER_SHARE) {
    const line = choose(book.ship.newcomers);
    if (line) return { text: line, kind: 'newcomers' };
  }
  if (ctx.topics?.length && rng() < TOPIC_SHARE) {
    const topic = ctx.topics[Math.floor(rng() * ctx.topics.length)];
    const line = choose(book.town[topic]);
    if (line) return { text: line, kind: topic };
  }
  if (dayOfWeek(ctx.today) === 0 && ctx.count % 2 === 0) {
    const line = choose(book.sunday);
    if (line) return { text: line, kind: 'sunday' };
  }
  const own = book.mood[`${ctx.color}:${speaker}`] ?? [];
  const line = choose(own.length ? own : (book.mood[`${ctx.color}:villager`] ?? []));
  return line ? { text: line, kind: 'mood' } : null;
}

// ---------- timing on screen ----------

/** Milliseconds per letter as the comment types itself out. */
export const TYPE_MS = 45;
/** How long a comment stays once fully written. */
export const SHOW_MS = 5000;
/** Pause between one comment disappearing and the next one starting. */
export const GAP_MS = 15000;
/** Wait before the first comment after opening the Town screen. */
export const FIRST_MS = 2500;
