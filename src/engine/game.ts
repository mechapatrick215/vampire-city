import { addNews, nextDay } from './chatter';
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
import { BUILDING_INFO, BUILDING_QUEST, bmi, goldFor, MINE_PARTS, QUESTS, RULES, SPECIALS } from './rules';
import { addDays, dayOfWeek, localDate, questWeekFor } from './time';
import { build, hasActive, newTown, populationCap, restore } from './town';
import { addVillagers, syncRoster } from './roster';
import type { BodyRecord, BuildKind, GameState, GiverId, GiverIntro, NightLog, QuestOffer, QuestType, Recap, RecapEvent, SleepRecord, SpecialKind, WorkoutRecord } from './types';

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
  if (kinds.has('mine')) pages.push('folk-otho');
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
      { text: 'Connect WHOOP in Settings and your sleep will decide how each night goes.', tone: 'info', rule: 'sleep-color' },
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
  if (!t.roster) {
    const landed = state.recaps.find((r) => r.id === 'welcome')?.date ?? localDate(state.startedAt, '+00:00');
    syncRoster(t, landed);
  } else if (t.roster.length !== t.population) {
    syncRoster(t, today);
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
    // WHOOP scores strain a little after the workout ends; pick it up on a later sync.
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

/** Is the player's BMI in the overweight range, by WHOOP's height and weight? */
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
    return { ok: false, reason: 'Needs your WHOOP recovery. Disconnect and reconnect WHOOP in Settings to share it.' };
  }
  if (type === 'weight' && !isOverweight(state.body)) {
    return { ok: false, reason: state.body ? 'Weight quests are only offered while your BMI is 25 or more.' : 'Needs your weight from WHOOP.' };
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
  checkOtho(state, today);
  checkMayor(state, today);
  checkRecruit(state, today);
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
  if (!intros.some((i) => i.giver === giver)) intros.push({ giver, showOn, seen: false });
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

/** Is Captain Hargrave's ship away fetching settlers on this day? */
export function shipAway(state: Pick<GameState, 'recruit'>, day: string): boolean {
  return Boolean(state.recruit && day < state.recruit.arrivesOn);
}

/** While the ship is away, the mayor stands in for the captain wherever he would appear. */
export function standIn(state: Pick<GameState, 'recruit'>, day: string, giver: GiverId): GiverId {
  return giver === 'captain' && shipAway(state, day) ? 'mayor' : giver;
}

/** Days until the ship comes back (0 once it has). */
export function daysUntilSettlers(state: GameState, today: string): number {
  if (!state.recruit) return 0;
  return Math.max(0, Math.round((Date.parse(state.recruit.arrivesOn) - Date.parse(today)) / 86400_000));
}

export function canRecruit(state: GameState, today: string): { ok: boolean; reason?: string; noGold?: boolean } {
  if (!mayorHere(state, today)) return { ok: false, reason: 'The mayor has not taken office yet.' };
  if (state.recruit) return { ok: false, reason: 'The ship is already away fetching settlers.' };
  const room = populationCap(state.town) - state.town.population;
  if (room < RULES.recruitCount) return { ok: false, reason: `No room for ${RULES.recruitCount} more. Build a dwelling first.` };
  if (state.town.gold < RULES.recruitCost) return { ok: false, reason: `Needs ${RULES.recruitCost} gold.`, noGold: true };
  return { ok: true };
}

/** Pay the mayor to send the ship for settlers. They arrive on the morning a week from today. */
export function doRecruit(prev: GameState, today: string): GameState {
  const check = canRecruit(prev, today);
  if (!check.ok) throw new Error(check.reason);
  const state = clone(prev);
  state.town.gold -= RULES.recruitCost;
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
  ensureIntros(state).push({ giver: 'captain', showOn: today, seen: false, heading: 'New settlers have arrived', lines });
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

export function doBuild(prev: GameState, kind: BuildKind, today?: string): GameState {
  if (kind === 'mine' && !(today && othoHere(prev, today))) throw new Error('Nobody knows where the old mine is yet.');
  const state = clone(prev);
  ensureIntros(state);
  state.town = build(state.town, kind, `b${state.nextId++}`);
  if (today) {
    addNews(state, kind, 'built', nextDay(today));
    if ((SPECIALS as string[]).includes(kind)) queueIntro(state, giverForBuilding(kind as SpecialKind), nextDay(today));
    checkOtho(state, today);
  }
  if (kind === 'library') unlock(state, 'library');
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
  return state;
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
