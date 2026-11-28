import { addNews, nextDay } from './chatter';
import { DIALOGUE, pickLine, type DialogueTopic } from './dialogue';
import { resolveNight } from './night';
import { abandon, canChoose, questProgress, refreshBoard, rerollOffers, review, startQuest, newBoard } from './quests';
import { QUEST_LADDERS, RULES, BUILDING_INFO } from './rules';
import { dayOfWeek, isEarningDay, localDate } from './time';
import { build, hasActive, newTown, restore } from './town';
import type { GameState, NightLog, QuestOffer, Recap, RecapEvent, SleepRecord, SpecialKind, WorkoutRecord } from './types';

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
  if (state.workouts.some((x) => x.id === w.id)) return;
  const minutes = Math.max(0, Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60_000));
  const date = localDate(w.start, w.tzOffset);
  const gold = isEarningDay(date) ? minutes * RULES.goldPerMinute : 0;
  state.workouts.push({ id: w.id, date, minutes, gold, sport: w.sport, debug: w.debug });
  state.town.gold += gold;
  state.pending.minutes += minutes;
  state.pending.gold += gold;
  if (gold === 0 && minutes > 0) {
    state.pending.events.push({ text: `A ${minutes}-minute Sunday ${w.sport} earned no gold. Sunday is a rest day.`, rule: 'sunday', tone: 'info' });
  }
}

function questLine(state: GameState, today: string): RecapEvent | null {
  const q = state.board.active;
  if (!q || today < q.weekStart) return null;
  if (dayOfWeek(today) === 3) {
    const r = review(q, state.workouts, today);
    return { text: `Midweek review: ${r.progress.label}. ${r.pace}`, rule: 'quests', tone: 'info' };
  }
  const p = questProgress(q, state.workouts);
  return { text: `Quest: ${QUEST_LADDERS[q.type].name}, ${p.label}.`, rule: 'quests', tone: 'info' };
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
  if (topic === 'green' && state.town.gold >= RULES.buildCost && state.nights.length % 3 === 0) topic = 'build';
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
    seen: false,
    debug: sleep.debug,
  };
  state.pending = { minutes: 0, gold: 0, events: [] };
  return recap;
}

function rollWeek(state: GameState, today: string): void {
  const r = refreshBoard(state.board, today, state.workouts, hasActive(state.town, 'trainingyard'));
  state.board = r.board;
  if (r.result) {
    state.town.gold += r.gold;
    const name = QUEST_LADDERS[r.result.type].name;
    const text =
      r.result.outcome === 'complete'
        ? `Quest complete (${name}): +${r.gold} gold.`
        : r.result.outcome === 'partial'
          ? `Quest half done (${name}): +${r.gold} gold.`
          : `Quest missed (${name}). No reward this week.`;
    state.pending.events.push({ text, rule: 'quests', tone: r.gold > 0 ? 'good' : 'warn' });
    if (r.result.outcome === 'complete') {
      const pages = unlock(state, 'quest-complete');
      if (pages.length) state.pending.events.push({ text: 'New codex page unlocked.', tone: 'info' });
    }
  }
}

export interface SyncInput {
  sleeps: SleepRecord[];
  workouts: WorkoutRecord[];
}

/** Apply new WHOOP records. Safe to call with overlapping data: anything already counted is skipped. */
export function applySync(prev: GameState, input: SyncInput, now: Date, today: string): GameState {
  const state = clone(prev);
  const startMs = Date.parse(state.startedAt);
  const workouts = [...input.workouts]
    .filter((w) => Date.parse(w.end) >= startMs)
    .sort((a, b) => Date.parse(a.end) - Date.parse(b.end));
  for (const w of workouts) creditWorkout(state, w);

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
  rollWeek(state, today);
  return state;
}

// ---------- player actions ----------

export function doBuild(prev: GameState, kind: SpecialKind | 'dwelling', today?: string): GameState {
  const state = clone(prev);
  state.town = build(state.town, kind, `b${state.nextId++}`);
  if (today) addNews(state, kind, 'built', nextDay(today));
  if (kind === 'library') unlock(state, 'library');
  return state;
}

export function doRestore(prev: GameState, buildingId: string, today?: string): GameState {
  const state = clone(prev);
  const b = state.town.buildings.find((x) => x.id === buildingId);
  state.town = restore(state.town, buildingId);
  if (b && today) addNews(state, b.kind, 'restored', nextDay(today));
  if (b?.kind === 'library') unlock(state, 'library');
  return state;
}

export function doPickQuest(prev: GameState, offer: QuestOffer, today: string): GameState {
  const check = canChoose(prev.board, today);
  if (!check.ok) throw new Error(check.reason);
  const state = clone(prev);
  state.board.active = startQuest(state.board, offer, today);
  return state;
}

export function doReroll(prev: GameState): GameState {
  if (prev.board.rerolled) throw new Error('Already rerolled this week.');
  if (prev.town.gold < RULES.rerollCost) throw new Error(`Needs ${RULES.rerollCost} gold.`);
  const state = clone(prev);
  state.town.gold -= RULES.rerollCost;
  state.board = rerollOffers(state.board);
  return state;
}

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
  state.recaps.push(nightToRecap(state, sleep, today, `${today}#debug${n}`));
  return state;
}

export function simulateWorkout(prev: GameState, minutes: number, now: Date): GameState {
  const state = clone(prev);
  const n = state.nextId++;
  creditWorkout(state, {
    id: `debug-workout-${n}`,
    start: new Date(now.getTime() - minutes * 60_000).toISOString(),
    end: now.toISOString(),
    tzOffset: tzOffsetOf(now),
    sport: 'test workout',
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
