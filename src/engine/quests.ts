import { QUEST_GIVER } from './givers';
import { makeRng } from './rng';
import { DEFAULT_QUESTS, isHabit, KG_TO_LB, questLevels, questReward, questTarget, QUESTS, RULES, withBarracks } from './rules';
import { device, strainValue } from './device';
import { addDays, dayOfWeek, questWeekFor } from './time';
import type { ActiveQuest, BodyRecord, QuestBoard, QuestOffer, QuestPart, QuestResult, QuestType, WorkoutLog } from './types';

/** What the quest board needs to know about the town when it posts offers. */
export interface OfferContext {
  /** Quests offered by active special buildings (weight only while overweight). */
  specials: QuestType[];
  /** The mayor hands out default quests too. */
  mayor: boolean;
  /** Captain Hargrave's ship is away: the mayor posts all the default quests. */
  captainAway?: boolean;
  /** Once the Mine is built: the building quests a mine quest may combine. Fewer than 2 = no mine quest. */
  mine?: QuestType[];
}

export const NO_SPECIALS: OfferContext = { specials: [], mayor: false };

/** What quest progress is measured from. */
export interface QuestData {
  workouts: WorkoutLog[];
  body?: BodyRecord | null;
  /** Recovery score per morning (WHOOP recovery or Garmin Body Battery on waking). */
  recoveries?: Record<string, number>;
}

export function unlockedLevel(board: Pick<QuestBoard, 'unlocked'>, type: QuestType): number {
  return Math.min(board.unlocked[type] ?? 0, questLevels(type) - 1);
}

/**
 * The week's offers. With no special buildings: two default quests.
 * With one: a default quest and that building's quest.
 * With two or more: a default quest and two building quests picked at random.
 * Once the Mine is built, one building quest gives way to a mine quest (after a fall with no buildings: two defaults and a mine quest).
 */
export function makeOffers(weekStart: string, unlocked: QuestBoard['unlocked'], ctx: OfferContext = NO_SPECIALS, salt = ''): QuestOffer[] {
  const rng = makeRng(`offers:${weekStart}:${salt}`);
  const defaults = [...DEFAULT_QUESTS];
  const pickDefault = (): QuestOffer => {
    const type = defaults.splice(Math.floor(rng() * defaults.length), 1)[0];
    const giver = ctx.mayor && rng() < 0.5 ? 'mayor' : 'captain';
    return { type, level: unlockedLevel({ unlocked }, type), giver: ctx.captainAway ? 'mayor' : giver };
  };
  const offers: QuestOffer[] = [pickDefault()];
  const mine = (ctx.mine?.length ?? 0) >= 2;
  if (ctx.specials.length === 0) offers.push(pickDefault());
  else {
    const pool = [...ctx.specials];
    const n = Math.min(mine ? 1 : 2, pool.length);
    for (let i = 0; i < n; i++) {
      const type = pool.splice(Math.floor(rng() * pool.length), 1)[0];
      offers.push({ type, level: unlockedLevel({ unlocked }, type), giver: QUEST_GIVER[type] });
    }
  }
  if (mine) {
    const pool = [...ctx.mine!];
    const parts = [0, 1].map(() => pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    offers.push({ type: 'mine', level: unlockedLevel({ unlocked }, 'mine'), giver: 'otho', parts });
  }
  return offers;
}

export function newBoard(today: string, ctx: OfferContext = NO_SPECIALS): QuestBoard {
  const weekStart = questWeekFor(today);
  const unlocked = {};
  return { weekStart, offers: makeOffers(weekStart, unlocked, ctx), rerolled: false, active: null, abandonedOn: null, unlocked, history: [] };
}

/** Workouts that count for a quest week: Sunday to Saturday. */
export function weekWorkouts(workouts: WorkoutLog[], weekStart: string): WorkoutLog[] {
  const end = addDays(weekStart, 6);
  return workouts.filter((w) => w.date >= weekStart && w.date <= end);
}

/** The seven days of a quest week, Sunday to Saturday: what habit and recovery quests count. */
export function habitDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

/** Mornings in the week with a green recovery. */
export function greenMornings(weekStart: string, recoveries: Record<string, number> | undefined): number {
  return habitDays(weekStart).filter((d) => (recoveries?.[d] ?? -1) >= RULES.greenRecovery).length;
}

export interface QuestProgress {
  value: number;
  target: number;
  fraction: number;
  label: string;
}

type ProgressInput = Pick<ActiveQuest, 'type' | 'target' | 'weekStart'> & Partial<Pick<ActiveQuest, 'startWeightKg' | 'checkins' | 'partQuests'>>;

export function questProgress(q: ProgressInput, data: QuestData | WorkoutLog[]): QuestProgress {
  const { workouts, body, recoveries } = Array.isArray(data) ? { workouts: data, body: null, recoveries: undefined } : data;
  const ws = weekWorkouts(workouts, q.weekStart);
  let value = 0;
  let need = q.target;
  let unit = 'min';
  switch (q.type) {
    case 'minutes':
      value = ws.reduce((n, w) => n + w.minutes, 0);
      break;
    case 'long':
      value = ws.reduce((m, w) => Math.max(m, w.minutes), 0);
      break;
    case 'days': {
      const perDay = new Map<string, number>();
      for (const w of ws) perDay.set(w.date, (perDay.get(w.date) || 0) + w.minutes);
      value = [...perDay.values()].filter((m) => m >= RULES.questDayMinutes).length;
      unit = 'days';
      break;
    }
    case 'weight': {
      const lost = q.startWeightKg && body ? (q.startWeightKg - body.weightKg) * KG_TO_LB : 0;
      value = Math.max(0, Math.round(lost * 10) / 10);
      const fraction = Math.min(1, value / q.target);
      return { value, target: q.target, fraction, label: `${value.toFixed(1)} / ${q.target.toFixed(1)} lb lost` };
    }
    case 'strain': {
      value = ws.filter((w) => (w.strain ?? 0) >= q.target).length;
      need = RULES.strainWorkouts;
      const fraction = Math.min(1, value / need);
      return { value, target: need, fraction, label: `${value} / ${need} workouts at ${strainValue(q.target)}+ ${device().strainName}` };
    }
    case 'recovery':
      value = greenMornings(q.weekStart, recoveries);
      unit = 'mornings';
      break;
    case 'mine': {
      // Both parts must be finished; the bar shows the average.
      const parts = (q.partQuests ?? []).map((p) => questProgress({ ...p, weekStart: q.weekStart }, data));
      const fraction = parts.length ? parts.reduce((n, p) => n + p.fraction, 0) / parts.length : 0;
      return { value: parts.filter((p) => p.fraction >= 1).length, target: parts.length, fraction, label: parts.map((p) => p.label).join(' and ') };
    }
    default: {
      // habit quests
      const days = habitDays(q.weekStart);
      value = days.filter((d) => q.checkins?.[d] === true).length;
      unit = q.type === 'reading' ? 'nights' : 'days';
    }
  }
  const fraction = Math.min(1, value / need);
  return { value, target: need, fraction, label: `${value} / ${need} ${unit}` };
}

/** Gold actually paid for a finished week. */
export function payout(reward: number, fraction: number, trainingYard: boolean, type: QuestType = 'minutes'): number {
  let base = 0;
  if (fraction >= 1) base = reward;
  else if (fraction >= RULES.partialAt) base = Math.round(reward * RULES.partialPays);
  return withBarracks(base, type, trainingYard);
}

/** The offer started automatically if none is picked. Never a mine quest. */
export function easierOffer(offers: QuestOffer[]): QuestOffer {
  const pool = offers.filter((o) => o.type !== 'mine');
  return [...(pool.length ? pool : offers)].sort((a, b) => questReward(a.type, a.level) - questReward(b.type, b.level))[0];
}

export function startQuest(board: QuestBoard, offer: QuestOffer, today: string, auto = false, body?: BodyRecord | null): ActiveQuest {
  const q: ActiveQuest = {
    type: offer.type,
    level: offer.level,
    giver: offer.giver,
    weekStart: board.weekStart,
    target: questTarget(offer.type, offer.level),
    reward: questReward(offer.type, offer.level),
    startedOn: today,
    auto,
  };
  if (offer.type === 'weight' && body) q.startWeightKg = body.weightKg;
  if (isHabit(offer.type)) q.checkins = {};
  if (offer.type === 'mine') {
    q.parts = offer.parts;
    q.partQuests = (offer.parts ?? []).map((type) => {
      const part: QuestPart = { type, target: questTarget(type, offer.level) };
      if (type === 'weight' && body) part.startWeightKg = body.weightKg;
      if (isHabit(type)) part.checkins = {};
      return part;
    });
  }
  return q;
}

/** The parts of a quest that ask a morning yes/no question: the quest itself, or a mine quest's habit parts. */
export function habitParts(q: ActiveQuest): { type: QuestType; checkins?: Record<string, boolean> }[] {
  if (q.type === 'mine') return (q.partQuests ?? []).filter((p) => isHabit(p.type));
  return isHabit(q.type) ? [q] : [];
}

/** Can the player pick or swap a quest today? */
export function canChoose(board: QuestBoard, today: string): { ok: boolean; reason?: string } {
  if (board.abandonedOn === today) return { ok: false, reason: 'You abandoned a quest today. Pick a new one tomorrow.' };
  if (today > addDays(board.weekStart, 6)) return { ok: false, reason: 'The quest week is over. Answer yesterday’s question first.' };
  const inWeek = today >= board.weekStart;
  if (board.active && inWeek && dayOfWeek(today) > 3) return { ok: false, reason: 'Free swaps end on Wednesday.' };
  return { ok: true };
}

/**
 * A habit quest's question still waiting for an answer today: always about yesterday.
 * Days the player never answered count as "no".
 */
export function pendingCheckin(q: ActiveQuest | null, today: string): string | null {
  return pendingPart(q, today)?.date ?? null;
}

/** The habit question waiting today, and which part of the quest it is for. */
export function pendingPart(q: ActiveQuest | null, today: string): { date: string; type: QuestType } | null {
  if (!q) return null;
  const yesterday = addDays(today, -1);
  if (!habitDays(q.weekStart).includes(yesterday)) return null;
  const part = habitParts(q).find((p) => !(p.checkins && yesterday in p.checkins));
  return part ? { date: yesterday, type: part.type } : null;
}

export interface WeekRollover {
  board: QuestBoard;
  result: QuestResult | null;
  gold: number;
  azurite: number;
}

/**
 * Bring the board up to date for `today`: pay out a finished week, open the next one,
 * and auto-start the easier offer if the week has begun with nothing picked.
 */
export function refreshBoard(
  board: QuestBoard,
  today: string,
  data: QuestData | WorkoutLog[],
  trainingYard: boolean,
  ctx: OfferContext = NO_SPECIALS,
): WeekRollover {
  let b: QuestBoard = { ...board };
  let result: QuestResult | null = null;
  let gold = 0;
  let azurite = 0;
  const current = questWeekFor(today);
  const body = Array.isArray(data) ? null : data.body;

  if (b.weekStart !== current) {
    if (b.active) {
      const p = questProgress(b.active, data);
      const isMine = b.active.type === 'mine';
      // Mine quests are all or nothing and pay azurite, never gold.
      const paid = isMine ? 0 : payout(b.active.reward, p.fraction, trainingYard, b.active.type);
      if (isMine && p.fraction >= 1) azurite = b.active.reward;
      result = {
        weekStart: b.active.weekStart,
        type: b.active.type,
        target: b.active.target,
        reward: b.active.reward,
        progress: p.fraction,
        paid,
        outcome: p.fraction >= 1 ? 'complete' : paid > 0 ? 'partial' : 'failed',
        giver: b.active.giver,
      };
      if (isMine) result.azurite = azurite;
      gold = paid;
      const unlocked = { ...b.unlocked };
      if (p.fraction >= 1) unlocked[b.active.type] = Math.max(unlocked[b.active.type] ?? 0, b.active.level + 1);
      b.unlocked = unlocked;
      b.history = [...b.history, result];
    }
    b = { ...b, weekStart: current, offers: makeOffers(current, b.unlocked, ctx), rerolled: false, active: null, abandonedOn: null };
  }

  // Sunday is for picking; if nothing is picked by Monday, the easiest offer starts (Sunday still counts).
  if (!b.active && today >= b.weekStart && dayOfWeek(today) !== 0 && b.abandonedOn === null) {
    b.active = startQuest(b, easierOffer(b.offers), today, true, body);
  }
  return { board: b, result, gold, azurite };
}

export function rerollOffers(board: QuestBoard, ctx: OfferContext = NO_SPECIALS): QuestBoard {
  return { ...board, rerolled: true, offers: makeOffers(board.weekStart, board.unlocked, ctx, 'reroll') };
}

export function abandon(board: QuestBoard, today: string): { board: QuestBoard; result: QuestResult | null } {
  if (!board.active) return { board, result: null };
  const a = board.active;
  const result: QuestResult = { weekStart: a.weekStart, type: a.type, target: a.target, reward: a.reward, progress: 0, paid: 0, outcome: 'abandoned', giver: a.giver };
  return { board: { ...board, active: null, abandonedOn: today, history: [...board.history, result] }, result };
}

/** Wednesday review: progress so far and the pace needed to finish by Saturday. */
export function review(q: ActiveQuest, data: QuestData | WorkoutLog[], today: string) {
  const p = questProgress(q, data);
  const saturday = addDays(q.weekStart, 6);
  const daysLeft = Math.max(0, Math.round((Date.parse(saturday) - Date.parse(today)) / 86400_000) + 1);
  const remaining = Math.max(0, p.target - p.value);
  const s = (n: number) => (n === 1 ? '' : 's');
  let pace: string;
  if (remaining === 0) pace = 'Done already. Anything more is a bonus for you, not your purse.';
  else if (q.type === 'minutes') pace = `${remaining} minutes to go: about ${Math.ceil(remaining / Math.max(1, daysLeft))} a day for ${daysLeft} day${s(daysLeft)}.`;
  else if (q.type === 'long') pace = `One session of ${q.target}+ minutes before Saturday night.`;
  else if (q.type === 'days') pace = `${remaining} more workout day${s(remaining)} needed, with ${daysLeft} day${s(daysLeft)} left.`;
  else if (q.type === 'weight') pace = `${(Math.round(remaining * 10) / 10).toFixed(1)} lb to go. Keep your weight up to date in ${device().weightSource}; I check it on Sunday.`;
  else if (q.type === 'mine') {
    pace = (q.partQuests ?? [])
      .map((part) => review({ ...q, ...part, partQuests: undefined } as ActiveQuest, data, today).pace)
      .join(' ');
  } else if (q.type === 'recovery') {
    const open = habitDays(q.weekStart).filter((d) => d >= today).length;
    pace = `${remaining} more green morning${s(remaining)} needed, with ${open} left.`;
  } else if (q.type === 'strain') pace = `${remaining} more workout${s(remaining)} at ${strainValue(q.target)}+ ${device().strainName} before Saturday night.`;
  else {
    const yesterday = addDays(today, -1);
    const open = habitDays(q.weekStart).filter((d) => d >= today || (d === yesterday && !(q.checkins && d in q.checkins))).length;
    pace = `${remaining} more ${q.type === 'reading' ? 'night' : 'day'}${s(remaining)} needed, with ${open} left.`;
  }
  let comment: string;
  if (q.type === 'mine') comment = p.fraction >= 1 ? 'Both parts done. The azurite is yours on Sunday.' : 'Both parts must be finished for the azurite. There is no half share in a mine.';
  else if (p.fraction >= 1) comment = 'Quest complete. The purse is yours on Sunday.';
  else if (p.fraction >= 0.5) comment = 'Past halfway. A third of the reward is already earned. Push for the rest.';
  else comment = 'Still within reach, and even half the target pays a third of the reward.';
  return { progress: p, daysLeft, pace, comment };
}

/** Name of a quest type, for messages. */
export const questName = (t: QuestType) => QUESTS[t].name;
