import { makeRng } from './rng';
import { QUEST_LADDERS, questReward, questTarget, RULES } from './rules';
import { addDays, dayOfWeek, questWeekFor } from './time';
import type { ActiveQuest, QuestBoard, QuestOffer, QuestResult, QuestType, WorkoutLog } from './types';

const TYPES: QuestType[] = ['minutes', 'long', 'days'];

export function makeOffers(weekStart: string, unlocked: Record<QuestType, number>, salt = ''): QuestOffer[] {
  const rng = makeRng(`offers:${weekStart}:${salt}`);
  const pool = [...TYPES];
  const first = pool.splice(Math.floor(rng() * pool.length), 1)[0];
  const second = pool[Math.floor(rng() * pool.length)];
  return [first, second].map((type) => ({ type, level: Math.min(unlocked[type], QUEST_LADDERS[type].targets.length - 1) }));
}

export function newBoard(today: string): QuestBoard {
  const weekStart = questWeekFor(today);
  const unlocked = { minutes: 0, long: 0, days: 0 };
  return { weekStart, offers: makeOffers(weekStart, unlocked), rerolled: false, active: null, abandonedOn: null, unlocked, history: [] };
}

/** Workouts that count for a quest week: Monday to Saturday of that week. */
export function weekWorkouts(workouts: WorkoutLog[], weekStart: string): WorkoutLog[] {
  const end = addDays(weekStart, 5);
  return workouts.filter((w) => w.date >= weekStart && w.date <= end);
}

export interface QuestProgress {
  value: number;
  target: number;
  fraction: number;
  label: string;
}

export function questProgress(q: { type: QuestType; target: number; weekStart: string }, workouts: WorkoutLog[]): QuestProgress {
  const ws = weekWorkouts(workouts, q.weekStart);
  let value = 0;
  if (q.type === 'minutes') value = ws.reduce((n, w) => n + w.minutes, 0);
  if (q.type === 'long') value = ws.reduce((m, w) => Math.max(m, w.minutes), 0);
  if (q.type === 'days') {
    const perDay = new Map<string, number>();
    for (const w of ws) perDay.set(w.date, (perDay.get(w.date) || 0) + w.minutes);
    value = [...perDay.values()].filter((m) => m >= RULES.questDayMinutes).length;
  }
  const fraction = Math.min(1, value / q.target);
  const unit = q.type === 'days' ? 'days' : 'min';
  return { value, target: q.target, fraction, label: `${value} / ${q.target} ${unit}` };
}

/** Gold actually paid for a finished week. */
export function payout(reward: number, fraction: number, trainingYard: boolean): number {
  let base = 0;
  if (fraction >= 1) base = reward;
  else if (fraction >= RULES.partialAt) base = Math.round(reward * RULES.partialPays);
  return trainingYard ? Math.round(base * (1 + RULES.trainingYardBonus)) : base;
}

export function easierOffer(offers: QuestOffer[]): QuestOffer {
  return [...offers].sort((a, b) => questReward(a.type, a.level) - questReward(b.type, b.level))[0];
}

export function startQuest(board: QuestBoard, offer: QuestOffer, today: string, auto = false): ActiveQuest {
  return {
    type: offer.type,
    level: offer.level,
    weekStart: board.weekStart,
    target: questTarget(offer.type, offer.level),
    reward: questReward(offer.type, offer.level),
    startedOn: today,
    auto,
  };
}

/** Can the player pick or swap a quest today? */
export function canChoose(board: QuestBoard, today: string): { ok: boolean; reason?: string } {
  if (board.abandonedOn === today) return { ok: false, reason: 'You abandoned a quest today. Pick a new one tomorrow.' };
  const dow = dayOfWeek(today);
  const inWeek = today >= board.weekStart;
  if (board.active && inWeek && (dow === 0 || dow > 3)) return { ok: false, reason: 'Free swaps end on Wednesday.' };
  if (inWeek && dow === 0) return { ok: false, reason: 'The quest week is over.' };
  return { ok: true };
}

export interface WeekRollover {
  board: QuestBoard;
  result: QuestResult | null;
  gold: number;
}

/**
 * Bring the board up to date for `today`: pay out a finished week, open the next one,
 * and auto-start the easier offer if the week has begun with nothing picked.
 */
export function refreshBoard(board: QuestBoard, today: string, workouts: WorkoutLog[], trainingYard: boolean): WeekRollover {
  let b: QuestBoard = { ...board };
  let result: QuestResult | null = null;
  let gold = 0;
  const current = questWeekFor(today);

  if (b.weekStart !== current) {
    if (b.active) {
      const p = questProgress(b.active, workouts);
      const paid = payout(b.active.reward, p.fraction, trainingYard);
      result = {
        weekStart: b.active.weekStart,
        type: b.active.type,
        target: b.active.target,
        reward: b.active.reward,
        progress: p.fraction,
        paid,
        outcome: p.fraction >= 1 ? 'complete' : paid > 0 ? 'partial' : 'failed',
      };
      gold = paid;
      const unlocked = { ...b.unlocked };
      if (p.fraction >= 1) unlocked[b.active.type] = Math.max(unlocked[b.active.type], b.active.level + 1);
      b.unlocked = unlocked;
      b.history = [...b.history, result];
    }
    b = { ...b, weekStart: current, offers: makeOffers(current, b.unlocked), rerolled: false, active: null, abandonedOn: null };
  }

  if (!b.active && today >= b.weekStart && dayOfWeek(today) !== 0 && b.abandonedOn === null) {
    b.active = startQuest(b, easierOffer(b.offers), today, true);
  }
  return { board: b, result, gold };
}

export function rerollOffers(board: QuestBoard): QuestBoard {
  return { ...board, rerolled: true, offers: makeOffers(board.weekStart, board.unlocked, 'reroll') };
}

export function abandon(board: QuestBoard, today: string): { board: QuestBoard; result: QuestResult | null } {
  if (!board.active) return { board, result: null };
  const a = board.active;
  const result: QuestResult = { weekStart: a.weekStart, type: a.type, target: a.target, reward: a.reward, progress: 0, paid: 0, outcome: 'abandoned' };
  return { board: { ...board, active: null, abandonedOn: today, history: [...board.history, result] }, result };
}

/** Wednesday review: progress so far and the pace needed to finish by Saturday. */
export function review(q: ActiveQuest, workouts: WorkoutLog[], today: string) {
  const p = questProgress(q, workouts);
  const saturday = addDays(q.weekStart, 5);
  const daysLeft = Math.max(0, Math.round((Date.parse(saturday) - Date.parse(today)) / 86400_000) + 1);
  const remaining = Math.max(0, q.target - p.value);
  let pace: string;
  if (remaining === 0) pace = 'Done already. Anything more is a bonus for your legs, not your purse.';
  else if (q.type === 'minutes') pace = `${remaining} minutes to go: about ${Math.ceil(remaining / Math.max(1, daysLeft))} a day for ${daysLeft} day${daysLeft === 1 ? '' : 's'}.`;
  else if (q.type === 'long') pace = `One session of ${q.target}+ minutes before Saturday night.`;
  else pace = `${remaining} more workout day${remaining === 1 ? '' : 's'} needed, with ${daysLeft} day${daysLeft === 1 ? '' : 's'} left.`;
  let comment: string;
  if (p.fraction >= 1) comment = 'Quest complete. The purse is yours on Sunday.';
  else if (p.fraction >= 0.5) comment = 'Past halfway. A third of the reward is already earned. Push for the rest.';
  else if (daysLeft >= remaining || q.type !== 'days') comment = 'Still within reach. Steady oars.';
  else comment = 'Rough seas. Even half the target pays a third of the reward.';
  return { progress: p, daysLeft, pace, comment };
}
