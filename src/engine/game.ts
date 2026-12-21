import { addNews, nextDay } from './chatter';
import { device } from './device';
import { DIALOGUE, pickLine, type DialogueTopic } from './dialogue';
import { resolveNight } from './night';
import { GIVERS, giverOf } from './givers';
import {
  abandon,
  canChoose,
  pendingCheckin,
  questProgress,
  refreshBoard,
  rerollOffers,
  review,
  startQuest,
  newBoard,
  habitParts,
  pendingPart,
  type OfferContext,
  type QuestData,
} from './quests';
import { BUILDING_INFO, BUILDING_QUEST, bmi, canShutterKind, goldFor, MINE_PARTS, QUESTS, RULES, SPECIALS } from './rules';
import { addDays, dayOfWeek, localDate, questWeekFor } from './time';
import { build, hasActive, hasBuilt, newTown, populationCap, restore, shutter } from './town';
import { chance, makeRng } from './rng';
import { PROSPECT_INTRO, PROSPECT_INTRO_AGAIN } from './intros';
import { addVillagers, ensureStories, redateRoster, syncRoster } from './roster';
import { MORALE_NIGHTS, moraleFor } from './morale';
import type { BodyRecord, Building, BuildKind, GameState, ShipNews, VampireNews, VillageRecords, WitchHunt, GiverId, GiverIntro, NightLog, QuestOffer, QuestType, Recap, RecapEvent, SleepRecord, SpecialKind, WorkoutRecord } from './types';

const KEEP_SNAPSHOTS = 10;
const KEEP_RECAPS = 120;

const MILESTONE_PAGES: Record<string, string[]> = {
  'vampires-arrive': ['lore-vampires'],
  'green-streak-3': ['lore-streak'],
  'green-streak-7': ['lore-week'],
  fall: ['lore-fall', 'lore-ruins'],
  'pop-200': ['lore-city'],
  'quest-complete': ['lore-quest'],
  library: ['mech-nights', 'mech-buildings', 'mech-quests', 'lore-ruins'],
};

/** Townsfolk pages open once their questgiver is in town: a building's giver when it is first built (even if it is now disused or a ruin). */
function unlockFolk(state: GameState, today: string): string[] {
  const kinds = new Set(state.town.buildings.map((b) => b.kind));
  const pages: string[] = [];
  for (const k of SPECIALS) if (kinds.has(k)) pages.push(`folk-${giverForBuilding(k)}`);
  if (kinds.has('mine') || kinds.has('outpost')) pages.push('folk-otho');
  if (kinds.has('coven')) pages.push('folk-witch');
  if ((state.town.azurite ?? 0) > 0 || kinds.has('mine') || kinds.has('outpost')) pages.push('lore-azurite');
  if (mayorHere(state, today)) pages.push('folk-mayor');
  const added = pages.filter((p) => !state.codex.includes(p));
  state.codex.push(...added);
  return added;
}

function unlock(state: GameState, milestone: string): string[] {
  const added = (MILESTONE_PAGES[milestone] || []).filter((p) => !state.codex.includes(p));
  state.codex.push(...added);
  return added;
}

export function newGame(now: Date, today: string): GameState {
  const state: GameState = {
    version: 1,
    // Count last night too, so the first sync already has a morning recap.
    startedAt: new Date(now.getTime() - 24 * 3600_000).toISOString(),
    town: newTown(),
    nights: [],
    workouts: [],
    processedSleepIds: [],
    recaps: [],
    board: newBoard(today),
    codex: ['arrival'],
    dialogueSeen: [],
    pending: { minutes: 0, gold: 0, events: [] },
    lastSyncAt: null,
    nextId: 1,
  };
  addVillagers(state.town, state.town.population, today);
  state.town.rosterDated = true;
  state.recaps.push({
    id: 'welcome',
    date: today,
    workoutMinutes: 0,
    goldEarned: 0,
    popBefore: state.town.population,
    popAfter: state.town.population,
    vampBefore: 0,
    vampAfter: 0,
    vampiresHidden: true,
    events: [
      { text: 'The settlers have landed: 100 villagers, 3 dwellings, the Town Hall and the Dock.', tone: 'info', rule: 'cap' },
      { text: 'Connect your WHOOP or Garmin in Settings and your sleep will decide how each night goes.', tone: 'info', rule: 'sleep-color' },
    ],
    dialogue: DIALOGUE.tutorial[0],
    seen: false,
  });
  state.dialogueSeen.push(DIALOGUE.tutorial[0]);
  return state;
}

function clone(state: GameState): GameState {
  return structuredClone(state);
}

/**
 * Keep one named villager per head of population. Saves from before the roster get theirs the first time
 * the game opens, everyone arriving on the day the settlers landed.
 */
function ensureRoster(state: GameState, today: string): void {
  const t = state.town;
  const landed = state.recaps.find((r) => r.id === 'welcome')?.date ?? localDate(state.startedAt, '+00:00');
  if (!t.roster) {
    syncRoster(t, landed);
  } else if (t.roster.length !== t.population) {
    syncRoster(t, today);
  }
  if (!t.rosterDated) {
    redateRoster(t, state.recaps, landed);
    t.rosterDated = true;
  }
  ensureStories(t);
}

/** Older saves get morale from the nights they remember, starting from medium, with no splash screen. */
function ensureMorale(state: GameState): void {
  const t = state.town;
  if (t.moons && t.morale) return;
  t.moons = state.nights.slice(-MORALE_NIGHTS).map((n) => n.color);
  t.morale = moraleFor(t.moons, 'medium');
}

/** Note a change of morale for the splash screen. Changes that cancel out before the player looks show nothing. */
function noteMorale(state: GameState, from: GameState['town']['morale'], to: GameState['town']['morale'], date: string): void {
  if (!from || !to || from === to) return;
  const open = state.moraleNews && !state.moraleNews.seen ? state.moraleNews : null;
  const start = open ? open.from : from;
  state.moraleNews = start === to ? null : { from: start, to, date, seen: false };
}

/** The morale splash to show when the app opens, if morale changed since it was last shown. */
export function moraleNewsDue(state: GameState): NonNullable<GameState['moraleNews']> | null {
  return state.moraleNews && !state.moraleNews.seen ? state.moraleNews : null;
}

export function doDismissMorale(prev: GameState): GameState {
  if (!moraleNewsDue(prev)) return prev;
  const state = clone(prev);
  state.moraleNews!.seen = true;
  return state;
}

/**
 * Note vampires coming to a town that had none, or the last of them going, for the cutscene. If the opposite happened
 * since the player last looked (they came and went again), the two cancel out and nothing is shown.
 */
function noteVampires(state: GameState, before: number, after: number, date: string): void {
  const kind = before === 0 && after > 0 ? 'appear' : before > 0 && after === 0 ? 'gone' : null;
  if (!kind) return;
  const open = vampireNewsDue(state);
  state.vampireNews = open && open.kind !== kind ? null : { kind, date, seen: false };
}

/** The vampire cutscene to show when the app opens, if vampires appeared or were all gone since it was last shown. */
export function vampireNewsDue(state: GameState): VampireNews | null {
  return state.vampireNews && !state.vampireNews.seen ? state.vampireNews : null;
}

export function doDismissVampires(prev: GameState): GameState {
  if (!vampireNewsDue(prev)) return prev;
  const state = clone(prev);
  state.vampireNews!.seen = true;
  return state;
}

/** The cutscenes that played (or are waiting to play) today: morale, vampires, the ship. */
export function cutscenesToday(state: GameState, today: string): ('morale' | 'vampires' | 'ship')[] {
  const out: ('morale' | 'vampires' | 'ship')[] = [];
  if (state.moraleNews?.date === today) out.push('morale');
  if (state.vampireNews?.date === today) out.push('vampires');
  if (state.shipNews?.date === today) out.push('ship');
  return out;
}

/** Play today's cutscenes again, in their usual order, from the scroll on the Morning screen. */
export function doReplayCutscenes(prev: GameState, today: string): GameState {
  const which = cutscenesToday(prev, today);
  if (!which.length) return prev;
  const state = clone(prev);
  if (which.includes('morale')) state.moraleNews!.seen = false;
  if (which.includes('vampires')) state.vampireNews!.seen = false;
  if (which.includes('ship')) state.shipNews!.seen = false;
  return state;
}

/** Older saves get their records from the mornings they still remember. */
function ensureRecords(state: GameState): VillageRecords {
  return (state.records ??= recordsFromHistory(state));
}

function recordsFromHistory(state: GameState): VillageRecords {
  {
    const t = state.town;
    const r: VillageRecords = { maxVillagers: t.population, minVillagers: t.population, maxVampires: t.vampires };
    for (const x of state.recaps) {
      r.maxVillagers = Math.max(r.maxVillagers, x.popBefore, x.popAfter);
      r.minVillagers = Math.min(r.minVillagers, x.popBefore, ...(x.popAfter > 0 ? [x.popAfter] : []));
      r.maxVampires = Math.max(r.maxVampires, x.vampBefore, x.vampAfter);
    }
    return r;
  }
}

/** Note the town's numbers in the records. `low`: the fewest villagers this night left (before a fall, if any). */
function noteRecords(state: GameState, low = state.town.population): void {
  const r = ensureRecords(state);
  const t = state.town;
  r.maxVillagers = Math.max(r.maxVillagers, t.population);
  if (low > 0) r.minVillagers = Math.min(r.minVillagers, low);
  r.minVillagers = Math.min(r.minVillagers, t.population);
  r.maxVampires = Math.max(r.maxVampires, t.vampires);
}

/**
 * The witch comes the first time the town drops below 80 villagers; Otho tells of the azurite in the hills the first
 * time it reaches 120. Each shows a pop-up on `day` and puts its building in the build menu from then on.
 */
function checkNewcomers(state: GameState, day: string, low = state.town.population): void {
  const pop = state.town.population;
  if (!state.covenFrom && low < RULES.covenBelow) {
    state.covenFrom = day;
    queueIntro(state, 'witch', day);
    state.pending.events.push({ text: 'A witch came to town at dusk. The Witch’s Coven can now be built.', rule: 'coven', tone: 'info' });
  }
  if (!state.prospectFrom && pop >= RULES.prospectAt) {
    state.prospectFrom = day;
    const met = Boolean(state.othoFrom);
    const text = met ? PROSPECT_INTRO_AGAIN : PROSPECT_INTRO;
    ensureIntros(state).push({ giver: 'otho', showOn: day, seen: false, heading: text.heading, lines: [...text.lines] });
    state.pending.events.push({ text: 'Otho came with news of azurite in the hills. The Prospector’s Outpost can now be built.', rule: 'outpost', tone: 'info' });
  }
}

function say(state: GameState, topic: DialogueTopic, seed: string): string {
  let line: string;
  // The first few mornings, the captain explains the game instead of commenting on the weather.
  const unseenTutorial = DIALOGUE.tutorial.filter((l) => !state.dialogueSeen.includes(l));
  if (unseenTutorial.length && (topic === 'green' || topic === 'amber' || topic === 'red' || topic === 'idle')) line = unseenTutorial[0];
  else line = pickLine(topic, seed, state.dialogueSeen);
  if (!state.dialogueSeen.includes(line)) state.dialogueSeen.push(line);
  return line;
}

function creditWorkout(state: GameState, w: WorkoutRecord): void {
  const seen = state.workouts.find((x) => x.id === w.id);
  if (seen) {
    // WHOOP scores strain a little after the workout ends (Garmin's Training Effect can also arrive late); pick it up on a later sync.
    if (seen.strain == null && w.strain != null) seen.strain = w.strain;
    return;
  }
  const minutes = Math.max(0, Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60_000));
  const date = localDate(w.start, w.tzOffset);
  const gold = goldFor(minutes);
  const log: GameState['workouts'][number] = { id: w.id, date, minutes, gold, sport: w.sport, debug: w.debug };
  if (w.strain != null) log.strain = w.strain;
  state.workouts.push(log);
  state.town.gold += gold;
  state.pending.minutes += minutes;
  state.pending.gold += gold;
}

export function questData(state: GameState): QuestData {
  return { workouts: state.workouts, body: state.body, recoveries: state.recoveries };
}

/** Is the player's BMI in the overweight range, by their latest height and weight? */
export function isOverweight(body: BodyRecord | null | undefined): boolean {
  return Boolean(body && body.heightM > 0 && bmi(body.heightM, body.weightKg) >= RULES.overweightBmi);
}

/** Can this building's quest be offered or picked right now? */
export function specialQuestOpen(state: GameState, type: QuestType): { ok: boolean; reason?: string } {
  if (type === 'mine') return hasMine(state) ? { ok: true } : { ok: false, reason: 'Build the Mine first.' };
  const kind = (Object.keys(BUILDING_QUEST) as SpecialKind[]).find((k) => BUILDING_QUEST[k] === type);
  if (!kind) return { ok: true };
  if (!hasActive(state.town, kind)) return { ok: false, reason: `The ${BUILDING_INFO[kind].name} is not in use.` };
  const usable = partUsable(state, type);
  if (!usable.ok) return usable;
  return { ok: true };
}

/** Can this building quest's data be measured right now (weight needs an overweight BMI, recovery needs the permission)? */
function partUsable(state: GameState, type: QuestType): { ok: boolean; reason?: string } {
  if (type === 'recovery' && state.recoveryUnavailable) {
    return { ok: false, reason: device().kind === 'garmin' ? 'Needs your Garmin Body Battery, which the last check could not read.' : 'Needs your WHOOP recovery. Disconnect and reconnect WHOOP in Settings to share it.' };
  }
  if (type === 'weight' && !isOverweight(state.body)) {
    return { ok: false, reason: state.body ? 'Weight quests are only offered while your BMI is 25 or more.' : device().kind === 'garmin' ? 'Needs your height (in Settings) and a weight from Garmin Connect.' : 'Needs your weight from WHOOP.' };
  }
  return { ok: true };
}

export function offerContext(state: GameState, today: string): OfferContext {
  const specials = SPECIALS.map((k) => BUILDING_QUEST[k]).filter((t) => specialQuestOpen(state, t).ok);
  const mine = hasMine(state) ? MINE_PARTS.filter((t) => partUsable(state, t).ok) : undefined;
  return { specials, mayor: mayorHere(state, today), mine, captainAway: shipAway(state, today) };
}

export function hasMine(state: Pick<GameState, 'town'>): boolean {
  return state.town.buildings.some((b) => b.kind === 'mine');
}

function questLine(state: GameState, today: string): RecapEvent | null {
  const q = state.board.active;
  if (!q || today < q.weekStart) return null;
  if (dayOfWeek(today) === 3) {
    const r = review(q, questData(state), today);
    return { text: `Midweek review: ${r.progress.label}. ${r.pace}`, rule: 'quests', tone: 'info' };
  }
  const p = questProgress(q, questData(state));
  return { text: `Quest: ${QUESTS[q.type].name}, ${p.label}.`, rule: 'quests', tone: 'info' };
}

function nightToRecap(state: GameState, sleep: SleepRecord, today: string, seedKey: string): Recap {
  const before = state.town;
  const date = localDate(sleep.end, sleep.tzOffset);
  const perf = sleep.performance ?? 0;
  const result = resolveNight(before, perf, seedKey);
  const log: NightLog = { sleepId: sleep.id, date, seedKey, performance: perf, color: result.color, debug: sleep.debug, townBefore: before };
  state.nights.push(log);
  for (const n of state.nights.slice(0, -KEEP_SNAPSHOTS)) delete n.townBefore;
  state.processedSleepIds.push(sleep.id);
  // Buildings that fell into disuse last night are talked about today.
  for (const b of result.town.buildings) {
    const was = before.buildings.find((x) => x.id === b.id);
    if (!result.fell && was?.status === 'active' && b.status === 'disused') addNews(state, b.kind, 'disused', date);
  }
  state.town = result.town;
  noteMorale(state, result.moraleBefore, result.morale, date);
  // A fallen town starts again without vampires: that is not the town defeating them.
  if (!result.fell) noteVampires(state, before.vampires, state.town.vampires, date);
  const low = result.fell ? 0 : state.town.population;
  noteRecords(state, low);
  checkNewcomers(state, date, low);

  const events: RecapEvent[] = [];
  if (state.pending.minutes > 0) {
    events.push({ text: `${state.pending.minutes} workout minutes earned ${state.pending.gold} gold.`, rule: 'gold', tone: 'good' });
  }
  events.push(...state.pending.events, ...result.events);
  const pages = result.milestones.flatMap((m) => unlock(state, m));
  if (pages.length) events.push({ text: `New codex page${pages.length > 1 ? 's' : ''} unlocked.`, tone: 'info' });
  const ql = questLine(state, today);
  if (ql) events.push(ql);

  let topic: DialogueTopic = result.topic;
  if (topic === 'green' && state.town.gold >= Math.min(...Object.values(RULES.buildCosts)) && state.nights.length % 3 === 0) topic = 'build';
  if (topic === 'green' && state.nights.length % 5 === 0) topic = 'lore';

  const recap: Recap = {
    id: `night-${sleep.id}`,
    date,
    sleepId: sleep.id,
    performance: Math.round(perf),
    color: result.color,
    workoutMinutes: state.pending.minutes,
    goldEarned: state.pending.gold,
    popBefore: before.population,
    popAfter: result.fell ? 0 : state.town.population,
    vampBefore: before.vampires,
    vampAfter: state.town.vampires,
    vampiresHidden: !state.town.vampiresRevealed && !result.fell,
    events,
    dialogue: say(state, topic, seedKey),
    speaker: shipAway(state, date) ? 'mayor' : 'captain',
    ...(result.taken.length ? { taken: result.taken } : {}),
    ...(result.left.length ? { left: result.left } : {}),
    ...(result.joined.length ? { joined: result.joined } : {}),
    seen: false,
    debug: sleep.debug,
  };
  state.pending = { minutes: 0, gold: 0, events: [] };
  return recap;
}

/**
 * On Sunday a habit quest waits for the answer about Saturday before it is paid out.
 * If the player doesn't open the app on Sunday, Monday settles it and Saturday counts as "no".
 */
function waitingForSaturday(state: GameState, today: string): boolean {
  const q = state.board.active;
  return Boolean(q && dayOfWeek(today) === 0 && q.weekStart !== questWeekFor(today) && habitParts(q).length && pendingCheckin(q, today));
}

/** Saves from before quest weeks started on Sunday name the week by its Monday. Move it back a day. */
function migrateWeek(state: GameState): void {
  const b = state.board;
  if (dayOfWeek(b.weekStart) !== 1) return;
  b.weekStart = addDays(b.weekStart, -1);
  if (b.active && dayOfWeek(b.active.weekStart) === 1) b.active.weekStart = addDays(b.active.weekStart, -1);
}

function rollWeek(state: GameState, today: string): void {
  if (!state.board.unlocked) state.board.unlocked = {};
  migrateWeek(state);
  noteRecords(state);
  checkNewcomers(state, today);
  checkWitches(state, today);
  checkProspectors(state, today);
  checkOtho(state, today);
  checkMayor(state, today);
  checkRecruit(state, today);
  checkSale(state, today);
  checkAzurite(state, today);
  const folk = unlockFolk(state, today);
  if (folk.length) state.pending.events.push({ text: `New codex page${folk.length > 1 ? 's' : ''} in Townsfolk.`, tone: 'info' });
  if (waitingForSaturday(state, today)) return;
  const r = refreshBoard(state.board, today, questData(state), hasActive(state.town, 'trainingyard'), offerContext(state, today));
  state.board = r.board;
  if (r.result) {
    state.town.gold += r.gold;
    state.town.azurite = (state.town.azurite ?? 0) + r.azurite;
    const name = QUESTS[r.result.type].name;
    const text =
      r.result.type === 'mine'
        ? r.azurite > 0
          ? `Mine quest complete: +${r.azurite} azurite.`
          : 'Mine quest missed. Both parts must be done for azurite.'
        : r.result.outcome === 'complete'
        ? `Quest complete (${name}): +${r.gold} gold.`
        : r.result.outcome === 'partial'
          ? `Quest half done (${name}): +${r.gold} gold.`
          : `Quest missed (${name}). No reward this week.`;
    state.pending.events.push({ text, rule: r.result.type === 'mine' ? 'mine' : 'quests', tone: r.gold > 0 || r.azurite > 0 ? 'good' : 'warn' });
    if (r.result.outcome === 'complete') {
      const pages = unlock(state, 'quest-complete');
      if (pages.length) state.pending.events.push({ text: 'New codex page unlocked.', tone: 'info' });
      const done = state.board.history.filter((h) => h.outcome === 'complete').length;
      if (!state.board.mayorFrom && done >= RULES.mayorAfterQuests) {
        state.board.mayorFrom = addDays(today, 1);
        queueIntro(state, 'mayor', state.board.mayorFrom);
        state.pending.events.push({
          text: `${GIVERS.mayor.name} has taken office. From now on she and ${GIVERS.captain.name} take turns posting the town's quests.`,
          rule: 'quests',
          tone: 'good',
        });
      }
    }
  }
}

export interface SyncInput {
  sleeps: SleepRecord[];
  workouts: WorkoutRecord[];
  /** Latest WHOOP height and weight; null when WHOOP would not share it. Left out: unchanged. */
  body?: BodyRecord | null;
  /** False when WHOOP would not share recovery. Left out: unchanged. */
  recoveryOk?: boolean;
}

/** Apply new WHOOP records. Safe to call with overlapping data: anything already counted is skipped. */
export function applySync(prev: GameState, input: SyncInput, now: Date, today: string): GameState {
  const state = clone(prev);
  if (input.body !== undefined) {
    state.bodyUnavailable = input.body === null;
    if (input.body) state.body = input.body;
  }
  if (input.recoveryOk !== undefined) state.recoveryUnavailable = !input.recoveryOk;
  // Recovery belongs to the morning the sleep ended.
  for (const s of input.sleeps) {
    if (s.nap || typeof s.recovery !== 'number') continue;
    (state.recoveries ??= {})[localDate(s.end, s.tzOffset)] = s.recovery;
  }
  if (state.recoveries) {
    const keepFrom = addDays(localDate(now.toISOString(), '+00:00'), -40);
    for (const d of Object.keys(state.recoveries)) if (d < keepFrom) delete state.recoveries[d];
  }
  const startMs = Date.parse(state.startedAt);
  const workouts = [...input.workouts]
    .filter((w) => Date.parse(w.end) >= startMs)
    .sort((a, b) => Date.parse(a.end) - Date.parse(b.end));
  for (const w of workouts) creditWorkout(state, w);

  ensureRoster(state, today);
  ensureMorale(state);
  rollWeek(state, today);

  const sleeps = input.sleeps
    .filter((s) => !s.nap && s.scored && s.performance !== null && Date.parse(s.end) >= startMs && !state.processedSleepIds.includes(s.id))
    .sort((a, b) => Date.parse(a.end) - Date.parse(b.end));
  for (const s of sleeps) {
    const date = localDate(s.end, s.tzOffset);
    state.recaps.push(nightToRecap(state, s, today, date));
  }
  state.recaps = state.recaps.slice(-KEEP_RECAPS);
  state.lastSyncAt = now.toISOString();
  return state;
}

/** Open the app: no new data, but the week may have rolled over. */
export function tick(prev: GameState, today: string): GameState {
  const state = clone(prev);
  ensureRoster(state, today);
  ensureMorale(state);
  rollWeek(state, today);
  return state;
}

// ---------- player actions ----------

// ---------- questgiver pop-ups and the endgame ----------

/** The questgiver who comes with a special building. */
export function giverForBuilding(kind: SpecialKind): GiverId {
  return (Object.keys(GIVERS) as GiverId[]).find((g) => GIVERS[g].building === kind)!;
}

/** Older saves have no pop-up list: buildings already standing have introduced themselves. */
function ensureIntros(state: GameState): NonNullable<GameState['intros']> {
  if (!state.intros) {
    const kinds = new Set(state.town.buildings.map((b) => b.kind));
    state.intros = SPECIALS.filter((k) => kinds.has(k)).map((k) => ({ giver: giverForBuilding(k), showOn: '', seen: true }));
  }
  return state.intros;
}

function queueIntro(state: GameState, giver: GiverId, showOn: string): void {
  const intros = ensureIntros(state);
  // Pop-ups with their own words (the captain's return, Otho's azurite news) don't stand in for the giver's introduction.
  if (!intros.some((i) => i.giver === giver && !i.lines)) intros.push({ giver, showOn, seen: false });
}

/** The questgiver pop-up to show today, if any. */
export function introDue(state: GameState, today: string): GiverId | null {
  return nextIntro(state, today)?.giver ?? null;
}

/** The whole pop-up due today, including its own words when it carries them (the captain's return). */
export function nextIntro(state: GameState, today: string): GiverIntro | null {
  return state.intros?.find((i) => !i.seen && i.showOn <= today) ?? null;
}

export function doDismissIntro(prev: GameState, giver: GiverId): GameState {
  const state = clone(prev);
  const i = state.intros?.find((x) => x.giver === giver && !x.seen) ?? state.intros?.find((x) => x.giver === giver);
  if (i) i.seen = true;
  return state;
}

// ---------- the mayor and recruiting settlers ----------

/** Has the mayor taken office? */
export function mayorHere(state: GameState, today: string): boolean {
  return Boolean(state.board.mayorFrom && today >= state.board.mayorFrom);
}

/** The mayor introduces herself once. Saves from before her pop-up get it the next time the app opens. */
function checkMayor(state: GameState, today: string): void {
  if (!mayorHere(state, today)) return;
  ensureIntros(state);
  queueIntro(state, 'mayor', state.board.mayorFrom!);
}

/** Is Captain Hargrave's ship away on this day, fetching settlers or selling azurite? */
export function shipAway(state: Pick<GameState, 'recruit' | 'sale'>, day: string): boolean {
  return Boolean((state.recruit && day < state.recruit.arrivesOn) || (state.sale && day < state.sale.arrivesOn));
}

/** Why the ship is away, for the Dock: 'recruit', 'sale', or null when it's in harbor. */
export function shipErrand(state: Pick<GameState, 'recruit' | 'sale'>): 'recruit' | 'sale' | null {
  return state.recruit ? 'recruit' : state.sale ? 'sale' : null;
}

/** Days until the ship comes back from whatever voyage it is on (0 once it has). */
export function daysUntilShip(state: Pick<GameState, 'recruit' | 'sale'>, today: string): number {
  const back = state.recruit?.arrivesOn ?? state.sale?.arrivesOn;
  if (!back) return 0;
  return Math.max(0, Math.round((Date.parse(back) - Date.parse(today)) / 86400_000));
}

/** While the ship is away, the mayor stands in for the captain wherever he would appear. */
export function standIn(state: Pick<GameState, 'recruit' | 'sale'>, day: string, giver: GiverId): GiverId {
  return giver === 'captain' && shipAway(state, day) ? 'mayor' : giver;
}

/** Days until the ship comes back (0 once it has). */
export function daysUntilSettlers(state: GameState, today: string): number {
  if (!state.recruit) return 0;
  return Math.max(0, Math.round((Date.parse(state.recruit.arrivesOn) - Date.parse(today)) / 86400_000));
}

/** What a recruiting voyage costs: more once the Coven stands, because settlers are wary of witches. */
export function recruitCost(state: Pick<GameState, 'town'>): number {
  return hasActive(state.town, 'coven') ? RULES.recruitCostWithCoven : RULES.recruitCost;
}

export function canRecruit(state: GameState, today: string): { ok: boolean; reason?: string; noGold?: boolean } {
  if (!mayorHere(state, today)) return { ok: false, reason: 'The mayor has not taken office yet.' };
  if (state.recruit) return { ok: false, reason: 'The ship is already away fetching settlers.' };
  if (state.sale) return { ok: false, reason: 'The ship is away selling azurite. Recruit once it is back.' };
  const room = populationCap(state.town) - state.town.population;
  if (room < RULES.recruitCount) return { ok: false, reason: `No room for ${RULES.recruitCount} more. Build a dwelling first.` };
  const cost = recruitCost(state);
  if (state.town.gold < cost) return { ok: false, reason: `Needs ${cost} gold.`, noGold: true };
  return { ok: true };
}

/** Pay the mayor to send the ship for settlers. They arrive on the morning a week from today. */
export function doRecruit(prev: GameState, today: string): GameState {
  const check = canRecruit(prev, today);
  if (!check.ok) throw new Error(check.reason);
  const state = clone(prev);
  state.town.gold -= recruitCost(state);
  state.recruit = { paidOn: today, arrivesOn: addDays(today, RULES.recruitDays), count: RULES.recruitCount };
  return state;
}

/** The ship comes back: settlers move in, as many as the dwellings hold, and the captain announces them. */
function checkRecruit(state: GameState, today: string): void {
  const r = state.recruit;
  if (!r || today < r.arrivesOn) return;
  const joined = Math.max(0, Math.min(r.count, populationCap(state.town) - state.town.population));
  state.town.population += joined;
  if (state.town.roster) addVillagers(state.town, joined, today);
  noteRecords(state);
  checkNewcomers(state, today);
  state.recruit = null;
  state.pending.events.push(
    joined > 0
      ? { text: `The ship is back: ${joined} new settlers joined the town.`, rule: 'recruit', tone: 'good' }
      : { text: 'The ship is back, but the dwellings were full and the settlers sailed on.', rule: 'recruit', tone: 'warn' },
  );
  const left = r.count - joined;
  const lines =
    joined > 0
      ? [
          `Land ho! I'm back from the mainland, and I've brought ${joined} new settlers to grow the community.`,
          'They heard about the town that keeps the vampires at bay, and they mean to sleep soundly here. Look after them and they will look after the town.',
        ]
      : ["I'm back from the mainland, but there wasn't a bed left in town for the settlers I brought, so they sailed on with the tide."];
  if (joined > 0 && left > 0) lines.push(`${left} more had to stay aboard: the dwellings are full. Build another and the next voyage will fill it.`);
  else lines.push('Whenever the town wants more hands, ask the mayor and I will sail again.');
  state.shipNews = {
    kind: 'recruit',
    date: today,
    seen: false,
    heading: joined > 0 ? 'New settlers have arrived' : 'The ship is back',
    lines,
    gain: joined > 0 ? `+${joined} villager${joined === 1 ? '' : 's'}` : 'No room for the settlers',
    newFaces: joined > 0,
  };
}

// ---------- selling azurite on the mainland ----------

/** Has the town ever had azurite? Selling it is offered from then on. */
export function azuriteKnown(state: Pick<GameState, 'azuriteFrom'>): boolean {
  return Boolean(state.azuriteFrom);
}

/** Note the first day the town has azurite (from the Mine, the prospectors, or an older save that already had some). */
function checkAzurite(state: GameState, today: string): void {
  if (!state.azuriteFrom && (state.town.azurite ?? 0) > 0) state.azuriteFrom = today;
}

export function canSellAzurite(state: GameState, count: number): { ok: boolean; reason?: string } {
  if (!azuriteKnown(state)) return { ok: false, reason: 'The town has no azurite to sell.' };
  if (state.recruit) return { ok: false, reason: 'The ship is away fetching settlers. Sell once it is back.' };
  if (state.sale) return { ok: false, reason: 'The ship is already away selling azurite.' };
  const have = state.town.azurite ?? 0;
  if (have < 1) return { ok: false, reason: 'No azurite in store.' };
  if (!Number.isInteger(count) || count < 1 || count > have) return { ok: false, reason: `Choose 1 to ${have} azurite.` };
  return { ok: true };
}

/** Load azurite on the ship to sell on the mainland: the gold comes back with the ship a week from today. */
export function doSellAzurite(prev: GameState, count: number, today: string): GameState {
  const check = canSellAzurite(prev, count);
  if (!check.ok) throw new Error(check.reason);
  const state = clone(prev);
  state.town.azurite = (state.town.azurite ?? 0) - count;
  state.sale = { paidOn: today, arrivesOn: addDays(today, RULES.saleDays), azurite: count, gold: count * RULES.azuriteGold };
  return state;
}

/** The ship comes back from the mainland with the gold for the azurite. */
function checkSale(state: GameState, today: string): void {
  const s = state.sale;
  if (!s || today < s.arrivesOn) return;
  state.sale = null;
  state.town.gold += s.gold;
  state.pending.events.push({ text: `The ship is back: ${s.azurite} azurite sold on the mainland for ${s.gold} gold.`, rule: 'azurite', tone: 'good' });
  state.shipNews = {
    kind: 'sale',
    date: today,
    seen: false,
    heading: 'The ship is back',
    lines: [
      `The mainland jewellers paid well for your blue stone: ${s.gold} gold for ${s.azurite} azurite.`,
      'Whenever you have more, I will carry it across.',
    ],
    gain: `${s.gold} gold`,
    azurite: s.azurite,
    gold: s.gold,
  };
}

/** The ship-returns cutscene, if it is waiting to be seen. */
export function shipNewsDue(state: GameState): ShipNews | null {
  return state.shipNews && !state.shipNews.seen ? state.shipNews : null;
}

export function doDismissShip(prev: GameState): GameState {
  if (!shipNewsDue(prev)) return prev;
  const state = clone(prev);
  state.shipNews!.seen = true;
  return state;
}

/** Did settlers move in today? Their first day gets the villagers talking about new faces. */
export function newFacesToday(state: GameState, today: string): boolean {
  return Boolean(state.shipNews?.kind === 'recruit' && state.shipNews.newFaces && state.shipNews.date === today);
}

/** Otho arrives the morning after all five special buildings first stand active together. */
function checkOtho(state: GameState, today: string): void {
  if (state.othoFrom || !SPECIALS.every((k) => hasActive(state.town, k))) return;
  ensureIntros(state);
  state.othoFrom = nextDay(today);
  queueIntro(state, 'otho', state.othoFrom);
}

/** Has Otho arrived, so the Mine can be built? */
export function othoHere(state: GameState, today: string): boolean {
  return Boolean(state.othoFrom && today >= state.othoFrom);
}

// ---------- the Witch's Coven and the Prospector's Outpost ----------

/** Can the Coven be built (the witch has come)? */
export function covenOpen(state: GameState, today: string): boolean {
  return Boolean(state.covenFrom && today >= state.covenFrom);
}

/** Can the Prospector's Outpost be built (Otho has told of the azurite in the hills)? */
export function outpostOpen(state: GameState, today: string): boolean {
  return Boolean(state.prospectFrom && today >= state.prospectFrom);
}

export type WitchPay = WitchHunt['paidWith'];

export function canHireWitches(state: GameState, pay: WitchPay): { ok: boolean; reason?: string; short?: boolean } {
  const t = state.town;
  if (!hasBuilt(t, 'coven')) return { ok: false, reason: 'Build the Witch’s Coven first.' };
  if (!hasActive(t, 'coven')) return { ok: false, reason: 'The Coven is shuttered. Reopen it to hire the witches.' };
  if (state.witches) return { ok: false, reason: 'The witches are already out hunting.' };
  if (!t.vampiresRevealed || t.vampires <= 0) return { ok: false, reason: 'There are no vampires to hunt.' };
  if (pay === 'gold' && t.gold < RULES.witchGold) return { ok: false, reason: `Needs ${RULES.witchGold} gold.`, short: true };
  if (pay === 'azurite' && (t.azurite ?? 0) < RULES.witchAzurite) return { ok: false, reason: `Needs ${RULES.witchAzurite} azurite.`, short: true };
  return { ok: true };
}

/** Send the witches hunting. They come back with the result two mornings later. */
export function doHireWitches(prev: GameState, pay: WitchPay, today: string): GameState {
  const check = canHireWitches(prev, pay);
  if (!check.ok) throw new Error(check.reason);
  const state = clone(prev);
  if (pay === 'gold') state.town.gold -= RULES.witchGold;
  else state.town.azurite = (state.town.azurite ?? 0) - RULES.witchAzurite;
  state.witches = { paidOn: today, returnsOn: addDays(today, RULES.witchDays), paidWith: pay };
  return state;
}

/** Days until the witches come back (0 once they have). */
export function daysUntilWitches(state: GameState, today: string): number {
  if (!state.witches) return 0;
  return Math.max(0, Math.round((Date.parse(state.witches.returnsOn) - Date.parse(today)) / 86400_000));
}

/**
 * How a hunt turns out. 50% (gold) or 75% (azurite) to kill a vampire; a success has a 10% chance to be a critical
 * that kills 2 or 3. Seeded by the day they were hired, so it is fixed once they set out.
 */
export function witchOutcome(hunt: WitchHunt): number {
  const rng = makeRng(`witches:${hunt.paidOn}:${hunt.paidWith}`);
  if (!chance(rng, hunt.paidWith === 'azurite' ? RULES.witchChanceAzurite : RULES.witchChanceGold)) return 0;
  if (!chance(rng, RULES.witchCritChance)) return 1;
  return chance(rng, 0.5) ? 2 : 3;
}

/** The witches come back: kill what they found and tell the town. */
function checkWitches(state: GameState, today: string): void {
  const hunt = state.witches;
  if (!hunt || today < hunt.returnsOn) return;
  state.witches = null;
  const t = state.town;
  const found = witchOutcome(hunt);
  const killed = Math.min(found, t.vampires);
  noteVampires(state, t.vampires, t.vampires - killed, today);
  t.vampires -= killed;
  let lines: string[];
  if (found === 0) {
    state.pending.events.push({ text: 'The witches came back empty-handed: the vampire slipped away.', rule: 'witches', tone: 'warn' });
    lines = ['We tracked one to the forest edge, but it slipped away before dawn. The fee is spent; such is the way of the craft.', 'Send us again whenever you wish.'];
  } else if (killed === 0) {
    state.pending.events.push({ text: 'The witches came back: there were no vampires left to hunt.', rule: 'witches', tone: 'info' });
    lines = ['We searched every cellar and every hollow tree, and found no vampires left in town. Keep sleeping well and it will stay that way.'];
  } else {
    state.pending.events.push({
      text: `The witches came back: ${killed} vampire${killed === 1 ? '' : 's'} destroyed${found > 1 ? ' (a critical hunt)' : ''}.`,
      rule: 'witches',
      tone: 'good',
    });
    lines =
      found > 1
        ? [`We found a nest under the old ruins. ${killed === 1 ? 'One vampire' : `${killed} vampires`} will trouble your town no more.`, 'A good night’s work, if I say so myself.']
        : ['We found one asleep in a cellar by the forest edge. It will not wake again.', 'Send us again whenever you wish.'];
  }
  if (t.vampires === 0 && killed > 0) lines.push('Your town is free of them, for now.');
  noteRecords(state);
  ensureIntros(state).push({ giver: 'witch', showOn: today, seen: false, heading: 'The witches are back', lines });
}

/** Each day since they last went out, the prospectors have a 10% chance of bringing back 1 azurite. */
function checkProspectors(state: GameState, today: string): void {
  if (!hasActive(state.town, 'outpost')) {
    // Shuttered: nobody goes out, and reopening doesn't roll the days it stood empty.
    if (hasBuilt(state.town, 'outpost')) state.prospectedThrough = today;
    return;
  }
  let day = state.prospectedThrough ?? addDays(today, -1);
  // Don't roll years of missed days at once.
  if (day < addDays(today, -60)) day = addDays(today, -60);
  let found = 0;
  while (day < today) {
    day = addDays(day, 1);
    if (chance(makeRng(`prospect:${day}`), RULES.prospectChance)) found++;
  }
  state.prospectedThrough = today;
  if (found > 0) {
    state.town.azurite = (state.town.azurite ?? 0) + found;
    state.pending.events.push({ text: `The prospectors came back from the hills with ${found} azurite.`, rule: 'outpost', tone: 'good' });
  }
}

/** Name the village. */
export function doNameVillage(prev: GameState, name: string): GameState {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 30);
  if (!clean) throw new Error('Give the village a name.');
  const state = clone(prev);
  state.villageName = clean;
  return state;
}

/** The village's records, worked out from the save if it predates them. */
export function villageRecords(state: GameState): VillageRecords {
  return state.records ?? recordsFromHistory(state);
}

export function doBuild(prev: GameState, kind: BuildKind, today?: string): GameState {
  if (kind === 'mine' && !(today && othoHere(prev, today))) throw new Error('Nobody knows where the old mine is yet.');
  if (kind === 'coven' && !(today && covenOpen(prev, today))) throw new Error('No witch has come to town yet.');
  if (kind === 'outpost' && !(today && outpostOpen(prev, today))) throw new Error('Nobody has heard of azurite in the hills yet.');
  const state = clone(prev);
  ensureIntros(state);
  state.town = build(state.town, kind, `b${state.nextId++}`);
  if (today) {
    addNews(state, kind, 'built', nextDay(today));
    if ((SPECIALS as string[]).includes(kind)) queueIntro(state, giverForBuilding(kind as SpecialKind), nextDay(today));
    checkOtho(state, today);
  }
  if (kind === 'library') unlock(state, 'library');
  // The prospectors set out tomorrow.
  if (kind === 'outpost' && today) state.prospectedThrough = today;
  if (today) unlockFolk(state, today);
  return state;
}

export function doRestore(prev: GameState, buildingId: string, today?: string): GameState {
  const state = clone(prev);
  const b = state.town.buildings.find((x) => x.id === buildingId);
  state.town = restore(state.town, buildingId);
  if (b && today) {
    addNews(state, b.kind, 'restored', nextDay(today));
    checkOtho(state, today);
  }
  if (b?.kind === 'library') unlock(state, 'library');
  // The prospectors set out again tomorrow.
  if (b?.kind === 'outpost' && today) state.prospectedThrough = today;
  return state;
}

/**
 * Shutter a building from the Town map: it stands disused, so its effect, its quests, its villagers' trade and its
 * walkers on the map all stop, and it no longer counts toward the 30-villagers-per-special rule. A quest from it that is
 * under way is cancelled with no reward (the player can pick another today). Witches already hunting finish their hunt.
 */
export function doShutter(prev: GameState, buildingId: string, today: string): GameState {
  const b = prev.town.buildings.find((x) => x.id === buildingId);
  if (!b || b.status !== 'active' || !canShutterKind(b.kind)) throw new Error('That building can’t be shuttered.');
  const state = clone(prev);
  state.town = shutter(state.town, buildingId);
  const name = BUILDING_INFO[b.kind].name;
  state.pending.events.push({ text: `You shuttered the ${name}.`, rule: 'disuse', tone: 'info' });
  addNews(state, b.kind, 'disused', today);
  const questType = (SPECIALS as string[]).includes(b.kind) ? BUILDING_QUEST[b.kind as SpecialKind] : null;
  if (questType) {
    const board = state.board;
    const q = board.active;
    if (q && q.type === questType) {
      board.history.push({ weekStart: q.weekStart, type: q.type, target: q.target, reward: q.reward, progress: 0, paid: 0, outcome: 'abandoned', giver: q.giver });
      board.active = null;
      // Not the player's doing, so no wait before picking another; a past date also stops the captain auto-starting one.
      board.abandonedOn = addDays(today, -1);
      state.pending.events.push({ text: `Quest cancelled (${QUESTS[q.type].name}): the ${name} is shuttered.`, rule: 'quests', tone: 'warn' });
    }
    board.offers = board.offers.filter((o) => o.type !== questType);
  }
  return state;
}

/** Is a quest from this building under way, so shuttering it would cancel the quest? */
export function shutterCancelsQuest(state: GameState, kind: Building['kind']): boolean {
  if (!(SPECIALS as string[]).includes(kind)) return false;
  return state.board.active?.type === BUILDING_QUEST[kind as SpecialKind];
}

export function doPickQuest(prev: GameState, offer: QuestOffer, today: string): GameState {
  const check = canChoose(prev.board, today);
  if (!check.ok) throw new Error(check.reason);
  const open = specialQuestOpen(prev, offer.type);
  if (!open.ok) throw new Error(open.reason);
  const state = clone(prev);
  state.board.active = startQuest(state.board, offer, today, false, state.body);
  return state;
}

export function doReroll(prev: GameState, today: string): GameState {
  if (prev.board.rerolled) throw new Error('Already rerolled this week.');
  if (prev.town.gold < RULES.rerollCost) throw new Error(`Needs ${RULES.rerollCost} gold.`);
  const state = clone(prev);
  state.town.gold -= RULES.rerollCost;
  state.board = rerollOffers(state.board, offerContext(state, today));
  return state;
}

/** The yes/no question for today's habit check-in, if one is waiting. */
export function checkinDue(state: GameState, today: string): { date: string; type: QuestType } | null {
  return pendingPart(state.board.active, today);
}

/** Record the answer to the morning question. On Sunday this also settles the week. */
export function doCheckin(prev: GameState, date: string, yes: boolean, today: string, part?: QuestType): GameState {
  const state = clone(prev);
  const q = state.board.active;
  if (!q) return prev;
  const target = habitParts(q).find((p) => !part || p.type === part);
  if (!target) return prev;
  target.checkins = { ...(target.checkins || {}), [date]: yes };
  rollWeek(state, today);
  return state;
}

export { giverOf };

export function doAbandon(prev: GameState, today: string): GameState {
  const state = clone(prev);
  state.board = abandon(state.board, today).board;
  return state;
}

export function markRecapsSeen(prev: GameState): GameState {
  if (prev.recaps.every((r) => r.seen)) return prev;
  const state = clone(prev);
  for (const r of state.recaps) r.seen = true;
  return state;
}

// ---------- debug panel ----------

export function simulateNight(prev: GameState, performance: number, now: Date, today: string): GameState {
  const state = clone(prev);
  const n = state.nextId++;
  const sleep: SleepRecord = {
    id: `debug-sleep-${n}`,
    start: new Date(now.getTime() - 8 * 3600_000).toISOString(),
    end: now.toISOString(),
    tzOffset: tzOffsetOf(now),
    nap: false,
    scored: true,
    performance,
    debug: true,
  };
  ensureRoster(state, today);
  ensureMorale(state);
  state.recaps.push(nightToRecap(state, sleep, today, `${today}#debug${n}`));
  return state;
}

/** Test tool: pretend WHOOP reported this recovery score for this morning. */
export function simulateRecovery(prev: GameState, score: number, today: string): GameState {
  const state = clone(prev);
  (state.recoveries ??= {})[today] = score;
  state.recoveryUnavailable = false;
  return state;
}

/** Test tool: pretend WHOOP reported this height and weight. */
export function simulateBody(prev: GameState, body: BodyRecord): GameState {
  const state = clone(prev);
  state.body = body;
  state.bodyUnavailable = false;
  return state;
}

export function simulateWorkout(prev: GameState, minutes: number, now: Date, strain?: number): GameState {
  const state = clone(prev);
  const n = state.nextId++;
  creditWorkout(state, {
    id: `debug-workout-${n}`,
    start: new Date(now.getTime() - minutes * 60_000).toISOString(),
    end: now.toISOString(),
    tzOffset: tzOffsetOf(now),
    sport: 'test workout',
    strain,
    debug: true,
  });
  return state;
}

/** Re-run a past night from its saved snapshot. Does not change the game; shows the same dice come up. */
export function replayNight(log: NightLog) {
  if (!log.townBefore) return null;
  return resolveNight(log.townBefore, log.performance, log.seedKey);
}

export function tzOffsetOf(d: Date): string {
  const m = -d.getTimezoneOffset();
  const sign = m < 0 ? '-' : '+';
  const a = Math.abs(m);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

export function describeBuilding(kind: keyof typeof BUILDING_INFO): string {
  return BUILDING_INFO[kind].name;
}
