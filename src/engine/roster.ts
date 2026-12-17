import { makeRng, type Rng } from './rng';
import { ROLES, crowdSize, villagerRoles } from './villagers';
import type { LostVillager, Recap, RecapVillager, SpecialKind, Town, Villager } from './types';

/**
 * The named villagers. The roster lives in the town and is saved with it, so a villager keeps the same
 * name, trade and story from day to day. It always holds exactly `town.population` people.
 * Each villager's dice come from their own id, so the same villager always gets the same story.
 */

const MEN = [
  'Thomas', 'Walter', 'Hugh', 'Geoffrey', 'Roger', 'Ralph', 'Piers', 'Osbert', 'Wat', 'John', 'William', 'Richard', 'Robert', 'Henry',
  'Simon', 'Nicholas', 'Gilbert', 'Adam', 'Stephen', 'Edmund', 'Bartholomew', 'Lambert', 'Giles', 'Martin', 'Philip', 'Reginald',
  'Alan', 'Godfrey', 'Jasper', 'Tobias', 'Ambrose', 'Hamon', 'Miles', 'Clement', 'Laurence', 'Denis', 'Baldwin', 'Fulk', 'Ivo', 'Jordan',
];
const WOMEN = [
  'Agnes', 'Margery', 'Joan', 'Isabel', 'Alice', 'Cecily', 'Matilda', 'Edith', 'Beatrix', 'Rohese', 'Emma', 'Avice', 'Juliana', 'Sybil',
  'Mabel', 'Lettice', 'Katherine', 'Margaret', 'Elena', 'Christian', 'Idonea', 'Muriel', 'Petronella', 'Amice', 'Denise', 'Eleanor',
  'Gillian', 'Helewise', 'Johanna', 'Lucy', 'Maud', 'Nichola', 'Parnel', 'Rose', 'Sarah', 'Tiffany', 'Wymarc', 'Ysolde', 'Annora', 'Hawise',
];
const SURNAMES = [
  'Fennick', 'Thorley', 'Haldane', 'Cole', 'Lacy', 'Marsh', 'Ashby', 'Pellow', 'Wren', 'Morrow', 'Crane', 'Dunn', 'Tench', 'Sallow',
  'Pike', 'Hale', 'Gale', 'Fletcher', 'Thatcher', 'Hollis', 'Marlowe', 'Baxter', 'Cooper', 'Draper', 'Fuller', 'Glover', 'Hayward',
  'Ingram', 'Kemp', 'Lister', 'Mercer', 'Nash', 'Osgood', 'Pargeter', 'Quarles', 'Rook', 'Sawyer', 'Tolley', 'Underhill', 'Vane',
  'Webb', 'Yeoman', 'Ashdown', 'Blackwood', 'Carver', 'Dauncey', 'Elwood', 'Fairweather', 'Gosling', 'Harrow', 'Kettle', 'Lowe',
  'Mallory', 'Norris', 'Overy', 'Pruett', 'Reeve', 'Stokes', 'Tanner', 'Woodward',
];

/** Trades of a 1450s settlement, listed more than once where more hands do that work. */
const TRADES = [
  'Farmer', 'Farmer', 'Farmer', 'Farmer', 'Fisher', 'Fisher', 'Woodcutter', 'Woodcutter', 'Carpenter', 'Blacksmith', 'Cooper',
  'Weaver', 'Baker', 'Brewer', 'Thatcher', 'Tanner', 'Miller', 'Shepherd', 'Mason', 'Fowler', 'Chandler', 'Salt boiler',
  'Collier', 'Hunter', 'Trapper', 'Cook', 'Potter', 'Sawyer', 'Ropemaker', 'Boatwright', 'Gardener', 'Swineherd',
];
const WOMENS_TRADES = ['Midwife', 'Laundress', 'Spinner', 'Dairymaid'];

type Category = 'feature' | 'why' | 'hopes' | 'known';

/**
 * Two of these, one sentence each, from different categories, make a villager's story.
 * {He} {he} {his} {him} become the right pronouns. Light and dark mixed. A leading "m|" marks a sentence only men get.
 * A villager saves their two picks as "category:index", so only ever add to the end of a list.
 */
const STORY: Record<Category, string[]> = {
  feature: [
    '{He} hums the same three notes while working, and nobody has heard the rest of the song.',
    'One of {his} eyes is brown and the other grey, so the sailors kept {him} away from the rigging.',
    '{He} is missing two fingers on the left hand; {he} says a wolf, {his} sister says dice.',
    '{He} smells of juniper and woodsmoke, and the dogs follow {him} everywhere.',
    '{He} walks with a limp from a barrel that fell in the hold, and it has never healed right.',
    '{He} laughs louder than anyone in the colony and never at anyone.',
    '{He} has a white streak in {his} hair that appeared the night the ship nearly sank.',
    '{He} sleeps with a sprig of garlic under {his} pillow and will not say who taught {him} to.',
    '{He} whistles to the birds and some of them whistle back.',
    'There is a burn scar across {his} palm that {he} rubs whenever the forest goes quiet.',
    '{He} is the tallest person in town and still ducks under every doorway out of habit.',
    '{He} counts things under {his} breath: steps, stones, the bells at dusk.',
    '{He} has bright red hair that the summer sun turns to copper.',
    '{He} has a lazy eye, and newcomers never know which of them {he} is looking at.',
    '{His} cheeks are ruddy in every weather, as if {he} has just come in from the cold.',
    '{He} is thin as a reed and eats more than any two sailors.',
    '{He} is built like an ox and once carried a cart wheel up from the shore on one shoulder.',
    '{He} has a brilliant smile with every tooth still {his} own, which nobody else in the colony can claim.',
    'm|{He} is bald as an egg and wears a wool cap even in August.',
    'm|{He} has a beard down to {his} belt and braids it when a storm is coming.',
    '{His} face is pitted with pox scars from the summer that emptied {his} street.',
    '{He} has a crooked nose, broken twice, and tells a different story about it each time.',
    '{He} is so freckled that the children try to count the spots and always give up.',
    '{His} hands are huge and gentle, and {he} can still thread a needle with them.',
    '{He} has a gap between {his} front teeth and whistles through it without meaning to.',
    '{He} has one ear notched like a marked sheep, and nobody asks how.',
    '{He} is short enough to stand upright in the ship\u2019s hold, and was glad of it the whole crossing.',
    '{His} hair went white at twenty, so strangers take {him} for an elder.',
    '{He} has pale, almost colourless eyes that the dogs will not meet.',
    '{His} voice is deep enough to carry across the river without shouting.',
    '{He} has a wine-red birthmark across one cheek that {his} mother called a kiss from God.',
    '{His} skin is weathered as brown as saddle leather from years on the water.',
    '{He} has thick black eyebrows that meet in the middle, and a temper to match.',
    '{He} has lost most of {his} teeth and grins anyway.',
    '{He} has long, quick fingers that can untie any knot, which makes some folk nervous.',
    '{He} is the palest soul in the colony and never burns in the sun, and some have begun to wonder.',
    '{His} hair is a wild black thicket that no comb has ever survived.',
    '{He} has a dimple in one cheek only, so {his} smile always looks like a secret.',
    '{He} stutters badly, except when {he} sings, when it vanishes entirely.',
    '{He} is round as a barrel and the lightest on {his} feet at any dance.',
    '{He} has a long scar from ear to chin and the gentlest manner in town.',
    '{He} has hair so fair it looks white under the moon.',
    '{He} wears a patch over one eye, and what lies beneath it is a matter of fierce debate.',
    '{He} has enormous ears that turn red whenever {he} is spoken to.',
  ],
  why: [
    '{He} left Kent after the sweating fever took everyone {he} had nursed that spring.',
    '{He} lost a boat in a wager in Bristol and signed on to escape the man who won it.',
    '{He} came to find a brother who sailed on the first ship and was never on the manifest.',
    '{He} ran from a marriage {his} father arranged to a man three times {his} age.',
    '{His} whole parish sailed, and {he} would not be the one left behind to tend the graves.',
    '{He} paid the passage with a ring {he} says was {his} mother\u2019s.',
    '{He} was promised land of {his} own, which no lord in England would ever have given {him}.',
    '{He} heard there were no tithes and no bishops across the sea, and laughed all the way to the dock.',
    '{He} burned down a tithe barn by accident, or so {he} says.',
    '{He} followed a dream about a bright shore that {he} has had since childhood.',
    'A debt collector in Southampton still has {his} name in a ledger.',
    '{He} wanted to see the edge of the world before getting old.',
    '{He} was a cutpurse in London until a judge offered {him} the ship or the rope.',
    '{He} is the youngest of nine, and there was nothing left to inherit but a spoon.',
    '{He} saw {his} village drowned when the sea wall broke and wanted ground that stays dry.',
    '{He} sailed to put an ocean between {him} and a ghost.',
    'A fortune teller said {he} would die in England, so {he} left.',
    '{He} lost everything in the French wars and had nothing left to lose.',
    '{He} came to preach to the wilderness, though the wilderness has not yet listened.',
    '{He} won {his} passage wrestling at a harvest fair.',
  ],
  hopes: [
    '{He} hopes to see {his} barley stand taller than {he} does.',
    '{He} hopes to brew an ale strong enough to make the town forget the winter.',
    '{He} means to raise a bell tower before dying, so the buried can hear it ring.',
    '{He} hopes to forge one blade fine enough to be buried with.',
    '{He} hopes to send for {his} children once there is a roof that does not leak.',
    '{He} hopes to clear enough forest that {he} never has to look into it again.',
    '{He} dreams of a mill on the river with {his} name carved over the door.',
    '{He} hopes to buy back the ring {he} sold for the passage.',
    '{He} hopes to grow old enough to be the one telling stories at the hearth.',
    '{He} wants to be the first to map the coast past the northern rocks.',
    '{He} hopes the vampires never learn {his} name.',
    '{He} hopes to plant an orchard and live long enough to eat from it.',
    '{He} hopes to marry someone who laughs at {his} jokes.',
    '{He} hopes to keep a herd of goats and name every one of them.',
    '{He} hopes to outlive every vampire in the forest, out of spite.',
    '{He} hopes to write a letter home one day, once {he} learns how to write.',
    '{He} wants a house with a glass window, just one.',
    '{He} hopes to be remembered for something other than the night {he} ran.',
    '{He} dreams of a feast where nobody has to count the loaves.',
    '{He} hopes the colony will one day need no watchmen at all.',
  ],
  known: [
    '{He} counts the trees along the forest edge every dusk and swears there is one more each week.',
    'At the hearth {his} sea serpent grows a fathom every time {he} tells the story.',
    '{He} weaves one red thread into everything {he} makes and will not say why.',
    '{He} sings hymns to the bread so it will rise, and it usually does.',
    '{He} walks out to the charcoal pits alone at night, and most folk would rather not ask why.',
    'Children bring {him} every hurt bird and fox kit they find.',
    '{He} keeps the best tally of who owes whom, and forgives most of it.',
    '{He} is the first to volunteer for the night watch and the last to talk about what {he} saw.',
    'Everyone knows {he} hides a flask in the well bucket.',
    '{He} settles every quarrel in town with a coin toss, and nobody has ever seen the coin land wrong.',
    '{He} knows the name of every settler, living and gone.',
    '{He} has buried more neighbours than anyone and still smiles at every new arrival.',
    '{He} reads the weather in the ache of {his} knees and has never been wrong.',
    '{He} is the best fiddler in the colony and the worst loser at dice.',
    '{He} has an opinion about everyone\u2019s bread, and shares it.',
    '{He} keeps a jar of teeth, and not all of them came from animals.',
    'Folk go to {him} for a cure for warts, and for things they will not say aloud.',
    '{He} talks to the dead in the churchyard as if they owe {him} rent.',
    '{He} finds lost things: lost tools, lost children, and once a lost cow.',
    '{He} can out-shout the gulls and out-drink the sailors.',
  ],
};
const CATEGORIES: Category[] = ['feature', 'why', 'hopes', 'known'];

function pickFrom<T>(rng: Rng, list: T[]): T {
  return list[Math.floor(rng() * list.length)];
}

function makeVillager(id: number, arrived: string, taken: Set<string>): Villager {
  const rng = makeRng(`villager:${id}`);
  const female = rng() < 0.5;
  let name = '';
  for (let tries = 0; tries < 12; tries++) {
    name = `${pickFrom(rng, female ? WOMEN : MEN)} ${pickFrom(rng, SURNAMES)}`;
    // Short enough to fit on one roster line, and not already someone else's.
    if (name.length <= 14 && !taken.has(name)) break;
  }
  taken.add(name);
  const job = female && rng() < 0.15 ? pickFrom(rng, WOMENS_TRADES) : pickFrom(rng, TRADES);
  return { id, name, female, job, arrived };
}

const STORY_KEYS: { key: string; cat: Category; male: boolean }[] = CATEGORIES.flatMap((cat) =>
  STORY[cat].map((text, i) => ({ key: `${cat}:${i}`, cat, male: text.startsWith('m|') })),
);

/**
 * Pick the villager's two story sentences: a pair no other living villager has, made of the
 * sentences the town has heard least, so stories spread across the whole pool.
 */
function giveStory(v: Villager, roster: Villager[]): void {
  const uses = new Map<string, number>();
  const pairs = new Set<string>();
  for (const o of roster) {
    if (o === v || !o.story) continue;
    for (const k of o.story) uses.set(k, (uses.get(k) ?? 0) + 1);
    pairs.add(o.story.join('+'));
  }
  const rng = makeRng(`story:${v.id}`);
  // Least-heard first; the random part only breaks ties.
  const order = STORY_KEYS.map((k, n) => ({ ...k, n, w: (uses.get(k.key) ?? 0) + rng() }))
    .filter((k) => v.female === false || !k.male)
    .sort((x, y) => x.w - y.w);
  let best: [string, string] = [order[0].key, order[order.length - 1].key];
  search: for (const x of order) {
    for (const y of order) {
      if (y.cat === x.cat) continue;
      // Saved in pool order, so the same two sentences always make the same pair.
      const pair: [string, string] = x.n < y.n ? [x.key, y.key] : [y.key, x.key];
      if (pairs.has(pair.join('+'))) continue;
      best = pair;
      break search;
    }
  }
  v.story = best;
}

/** Older saves' villagers had no saved story: give each one now. */
export function ensureStories(t: Town): void {
  const roster = t.roster ?? [];
  for (const v of roster) if (!v.story) giveStory(v, roster);
}

/** Add `n` newcomers who arrived on `date`. */
export function addVillagers(t: Town, n: number, date: string): void {
  if (n <= 0) return;
  const roster = (t.roster ??= []);
  const taken = new Set(roster.map((v) => v.name));
  let next = t.nextVillagerId ?? 1;
  for (let i = 0; i < n; i++) {
    const v = makeVillager(next++, date, taken);
    roster.push(v);
    giveStory(v, roster);
  }
  t.nextVillagerId = next;
}

/** The villagers the vampires take: chosen at random, removed from the roster and written in the record of the lost. */
export function takeVillagers(t: Town, n: number, date: string, rng: Rng): LostVillager[] {
  const roster = t.roster;
  if (!roster || n <= 0) return [];
  const roles = rosterRoles(t);
  const out: LostVillager[] = [];
  for (let i = 0; i < n && roster.length; i++) {
    const [v] = roster.splice(Math.floor(rng() * roster.length), 1);
    out.push({ name: v.name, job: tradeLabel(v, roles.get(v.id)), arrived: v.arrived, died: date });
  }
  (t.lost ??= []).push(...out);
  return out;
}

/** Villagers who give up and leave: chosen at random and taken off the roster, with no record (they are not dead). */
export function leaveVillagers(t: Town, n: number, rng: Rng): RecapVillager[] {
  const roster = t.roster;
  if (!roster || n <= 0) return [];
  const roles = rosterRoles(t);
  const out: RecapVillager[] = [];
  for (let i = 0; i < n && roster.length; i++) {
    const [v] = roster.splice(Math.floor(rng() * roster.length), 1);
    out.push({ name: v.name, job: tradeLabel(v, roles.get(v.id)) });
  }
  return out;
}

/**
 * Make the roster match the population. Saves from before the roster get one, with everyone arriving on `date`.
 * Anyone extra leaves without a record (only the vampires' victims are written down).
 */
export function syncRoster(t: Town, date: string): void {
  const roster = (t.roster ??= []);
  if (roster.length < t.population) addVillagers(t, t.population - roster.length, date);
  else if (roster.length > t.population) roster.splice(0, roster.length - t.population);
}

/** Arrivals the morning recaps tell of: green-night growth, the mayor's settlers, newcomers on high morale. */
const ARRIVALS = [/^\+(\d+) villagers arrived\./, /^The ship is back: (\d+) new settlers joined/, /^Morale is high: (\d+) newcomers? /];

/**
 * Saves that got their roster after people had already arrived gave everyone the landing date.
 * Give back the real dates the recaps remember: the most recent arrivals go to the most recently named villagers
 * among those still showing the landing date. Arrivals already on the roster under their own date are left alone,
 * and nothing before the town's last fall counts.
 */
export function redateRoster(t: Town, recaps: Recap[], landed: string): void {
  const roster = t.roster;
  if (!roster) return;
  const sorted = [...recaps].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let lastFall = -1;
  sorted.forEach((r, i) => {
    if (r.events.some((e) => e.rule === 'fall')) lastFall = i;
  });
  const base = lastFall >= 0 ? sorted[lastFall].date : landed;
  const arrivals: { date: string; n: number }[] = [];
  for (const r of sorted.slice(lastFall + 1)) {
    if (r.id === 'welcome') continue;
    for (const e of r.events) {
      for (const re of ARRIVALS) {
        const m = re.exec(e.text);
        if (m) arrivals.push({ date: r.date, n: Number(m[1]) });
      }
    }
  }
  const dated = new Set(roster.map((v) => v.arrived));
  const pool = roster.filter((v) => v.arrived === base).sort((a, b) => b.id - a.id);
  let next = 0;
  for (const a of arrivals.reverse()) {
    if (a.date <= base || dated.has(a.date)) continue;
    for (let i = 0; i < a.n && next < pool.length; i++) pool[next++].arrived = a.date;
  }
}

/**
 * Who has a second trade from an active special building. The share matches the villagers of that type on the town map,
 * and the same people keep it as long as the building stays in use.
 */
export function rosterRoles(t: Town): Map<number, Role> {
  const roster = t.roster ?? [];
  const counts = new Map<Role, number>();
  for (const k of villagerRoles(t, crowdSize(t.population))) if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  const out = new Map<number, Role>();
  for (const [kind, count] of counts) {
    const order = roster.filter((v) => !out.has(v.id)).sort((a, b) => rank(a.id, kind) - rank(b.id, kind));
    for (const v of order.slice(0, count)) out.set(v.id, kind);
  }
  return out;
}

function rank(id: number, kind: Role): number {
  return makeRng(`role:${kind}:${id}`)();
}

/** "Farmer", or "Farmer and watchman" while the villager also serves a special building. */
export function tradeLabel(v: Villager, role?: Role): string {
  if (!role) return v.job;
  return `${v.job} and ${ROLES[role].name.toLowerCase()}`;
}

/** Two sentences about the villager, two of: a feature, why they came, their hopes, how they're known. */
export function villagerStory(v: Villager): string {
  const keys = v.story ?? ['feature:0', 'known:0'];
  const p = v.female
    ? { He: 'She', he: 'she', his: 'her', His: 'Her', him: 'her' }
    : { He: 'He', he: 'he', his: 'his', His: 'His', him: 'him' };
  const fill = (s: string) => s.replace(/\{(He|he|his|His|him)\}/g, (_, k: keyof typeof p) => p[k]);
  const line = (key: string) => {
    const [cat, i] = key.split(':');
    return fill((STORY[cat as Category]?.[Number(i)] ?? '').replace(/^m\|/, ''));
  };
  return keys.map(line).join(' ');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-09" as "9 Dec 26". */
export function shortDate(ymd: string): string {
  const [y, m, d] = ymd.split('-');
  if (!y || !m || !d) return ymd;
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
}

/**
 * Who says a villager comment: a random villager from the roster. A watchman's line comes from someone who
 * stands watch, and an ordinary villager's sprite (man or woman) gets a name to match, where the roster has one.
 */
export function speakerName(t: Town, role: Role | null, female: boolean | null, rand: () => number): string | null {
  const roster = t.roster ?? [];
  if (!roster.length) return null;
  const roles = rosterRoles(t);
  const tiers = [
    roster.filter((v) => (roles.get(v.id) ?? null) === role && (female === null || v.female === female)),
    roster.filter((v) => (roles.get(v.id) ?? null) === role),
    roster,
  ];
  const pool = tiers.find((p) => p.length)!;
  return pool[Math.floor(rand() * pool.length)].name;
}

/** A building trade a villager can hold on the roster: the special buildings', the Mine's and the Prospector's Outpost's. */
type Role = SpecialKind | Exclude<keyof typeof ROLES, 'coven'>;
