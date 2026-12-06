import { describe, expect, it } from 'vitest';
import { applySync, checkinDue, doBuild, doCheckin, doPickQuest, newGame, offerContext, simulateBody, tick } from './game';
import { giverOf } from './givers';
import { makeOffers, questProgress } from './quests';
import { goldFor, KG_TO_LB, QUESTS } from './rules';
import type { GameState, QuestType, SpecialKind, WorkoutRecord } from './types';

// 2026-11-22 is a Sunday; the quest week runs Sunday 22nd to Saturday 28th, settled Sunday 29th.
const SUN = '2026-11-22';
const MON = '2026-11-23';
const SAT = '2026-11-28';
const NEXT_SUN = '2026-11-29';
const NEXT_MON = '2026-11-30';

const lb = (pounds: number) => pounds / KG_TO_LB;

function game(buildings: SpecialKind[] = [], gold = 1000): GameState {
  let g = newGame(new Date('2026-11-21T12:00:00Z'), '2026-11-21');
  g = { ...g, town: { ...g.town, gold, population: 140 } };
  for (const k of buildings) g = doBuild(g, k);
  return g;
}

const workout = (id: string, date: string, minutes: number, strain?: number | null): WorkoutRecord => ({
  id,
  start: `${date}T17:00:00Z`,
  end: new Date(Date.parse(`${date}T17:00:00Z`) + minutes * 60_000).toISOString(),
  tzOffset: '-05:00',
  sport: 'running',
  strain,
});

/** Start a specific quest on Sunday for the coming week. */
function pick(g: GameState, type: QuestType, level = 0): GameState {
  g = tick(g, SUN);
  return doPickQuest(g, { type, level }, SUN);
}

describe('gold', () => {
  it('pays 1 gold per 2 minutes, rounded down per workout', () => {
    expect(goldFor(30)).toBe(15);
    expect(goldFor(31)).toBe(15);
    expect(goldFor(1)).toBe(0);
  });
});

describe('quest offers', () => {
  it('two default quests from the captain with no special buildings', () => {
    const offers = makeOffers(MON, {});
    expect(offers).toHaveLength(2);
    expect(offers.every((o) => ['minutes', 'long', 'days'].includes(o.type) && o.giver === 'captain')).toBe(true);
    expect(offers[0].type).not.toBe(offers[1].type);
  });

  it('one default and one building quest with one special building', () => {
    const offers = makeOffers(MON, {}, { specials: ['reading'], mayor: false });
    expect(offers.map((o) => o.type)[1]).toBe('reading');
    expect(giverOf(offers[1])).toBe('scholar');
  });

  it('three offers with two or more, the building quests picked at random', () => {
    const seen = new Set<string>();
    for (let w = 0; w < 30; w++) {
      const offers = makeOffers(`2027-01-${String(w + 1).padStart(2, '0')}`, {}, { specials: ['reading', 'clean', 'scripture'], mayor: false });
      expect(offers).toHaveLength(3);
      expect(['minutes', 'long', 'days']).toContain(offers[0].type);
      expect(offers[1].type).not.toBe(offers[2].type);
      offers.slice(1).forEach((o) => seen.add(o.type));
    }
    expect(seen.size).toBe(3);
  });

  it('only from buildings in use, and weight only while BMI is 25 or more', () => {
    let g = game(['watchtower', 'library']);
    expect(offerContext(g, MON).specials).toEqual(['reading']); // no weight from WHOOP yet
    g = simulateBody(g, { heightM: 1.8, weightKg: 90 }); // BMI 27.8
    expect(offerContext(g, MON).specials).toEqual(['weight', 'reading']);
    g = simulateBody(g, { heightM: 1.8, weightKg: 75 }); // BMI 23.1
    expect(offerContext(g, MON).specials).toEqual(['reading']);
    g = { ...g, town: { ...g.town, buildings: g.town.buildings.map((b) => (b.kind === 'library' ? { ...b, status: 'disused' as const } : b)) } };
    expect(offerContext(g, MON).specials).toEqual([]);
    expect(() => doPickQuest(tick(g, SUN), { type: 'reading', level: 0 }, SUN)).toThrow(/not in use/);
  });
});

describe('weight quests', () => {
  it('compare the weight at the start with the latest weight on Sunday', () => {
    let g = simulateBody(game(['watchtower']), { heightM: 1.8, weightKg: lb(200) });
    g = pick(g, 'weight', 0);
    expect(g.board.active!.startWeightKg).toBeCloseTo(lb(200));
    g = simulateBody(g, { heightM: 1.8, weightKg: lb(199.5) });
    expect(questProgress(g.board.active!, { workouts: [], body: g.body }).value).toBe(0.5);
    const gold = g.town.gold;
    g = tick(g, NEXT_SUN);
    expect(g.board.history.at(-1)!.outcome).toBe('complete');
    expect(g.town.gold - gold).toBe(25);
  });

  it('still pays if the BMI drops under 25 during the quest, then stops being offered', () => {
    // 1.8 m: BMI 25 is about 178.6 lb
    let g = simulateBody(game(['watchtower']), { heightM: 1.8, weightKg: lb(179) });
    g = pick(g, 'weight', 0);
    g = simulateBody(g, { heightM: 1.8, weightKg: lb(178) });
    g = tick(g, NEXT_SUN);
    expect(g.board.history.at(-1)!.outcome).toBe('complete');
    expect(g.board.offers.some((o) => o.type === 'weight')).toBe(false);
  });
});

describe('habit quests', () => {
  it('ask about yesterday each morning, and Sunday waits for the Saturday answer before paying', () => {
    let g = pick(game(['library']), 'reading', 0); // 4 nights
    expect(checkinDue(g, SUN)).toBeNull(); // asks about Sunday night on Monday
    expect(checkinDue(g, MON)).toEqual({ date: SUN, type: 'reading' });
    g = doCheckin(g, SUN, true, MON);
    expect(checkinDue(g, MON)).toBeNull();
    g = doCheckin(g, MON, true, '2026-11-24');
    // Tuesday to Thursday skipped: they count as no.
    g = doCheckin(g, '2026-11-27', true, SAT);
    const gold = g.town.gold;
    g = tick(g, NEXT_SUN);
    expect(g.board.active!.weekStart).toBe(SUN); // not settled yet
    expect(checkinDue(g, NEXT_SUN)).toEqual({ date: SAT, type: 'reading' });
    g = doCheckin(g, SAT, true, NEXT_SUN);
    expect(g.board.weekStart).toBe(NEXT_SUN);
    expect(g.board.history.at(-1)!.outcome).toBe('complete');
    expect(g.town.gold - gold).toBe(25);
  });

  it('settles on Monday with Saturday as "no" if the app is not opened on Sunday', () => {
    let g = pick(game(['temple']), 'scripture', 0);
    for (const [day, ask] of [[MON, SUN], ['2026-11-24', MON], ['2026-11-25', '2026-11-24']]) g = doCheckin(g, ask, true, day);
    g = tick(g, NEXT_MON);
    const r = g.board.history.at(-1)!;
    expect(r.type).toBe('scripture');
    expect(r.outcome).toBe('partial'); // 3 of 4
  });
});

describe('strain quests', () => {
  it('count workouts at or above the strain target, picking up strain scored later', () => {
    let g = pick(game(['trainingyard']), 'strain', 0); // 3 workouts at 9.5+
    g = tick(g, MON);
    g = applySync(g, { sleeps: [], workouts: [workout('a', MON, 40, 10), workout('b', '2026-11-24', 40, 9), workout('c', '2026-11-25', 40, null)] }, new Date(), '2026-11-25');
    expect(questProgress(g.board.active!, g.workouts).value).toBe(1);
    g = applySync(g, { sleeps: [], workouts: [workout('c', '2026-11-25', 40, 12), workout('d', '2026-11-26', 40, 9.5)] }, new Date(), '2026-11-26');
    expect(questProgress(g.board.active!, g.workouts).value).toBe(3);
  });
});

describe('the mayor', () => {
  it('starts handing out default quests the day after the second completed quest', () => {
    let g = game([], 0);
    const complete = (g: GameState, sunday: string, nextSunday: string) => {
      g = tick(g, sunday);
      g = doPickQuest(g, { type: 'minutes', level: 0 }, sunday);
      const monday = g.board.weekStart;
      const ws = [0, 1, 2, 3, 4].map((i) => workout(`${monday}-${i}`, new Date(Date.parse(monday) + i * 86400_000).toISOString().slice(0, 10), 40));
      g = applySync(g, { sleeps: [], workouts: ws }, new Date(), nextSunday);
      return g;
    };
    g = complete(g, SUN, NEXT_SUN);
    expect(g.board.mayorFrom).toBeUndefined();
    g = complete(g, NEXT_SUN, '2026-12-06');
    expect(g.board.mayorFrom).toBe('2026-12-07');
    expect(g.pending.events.some((e) => e.text.includes('Mayor'))).toBe(true);
    // Over many weeks the default quest comes from either of them.
    const givers = new Set<string>();
    for (let w = 0; w < 20; w++) {
      const ctx = offerContext(g, '2026-12-07');
      givers.add(makeOffers(`2027-02-${String(w + 1).padStart(2, '0')}`, {}, ctx)[0].giver!);
    }
    expect(givers).toEqual(new Set(['captain', 'mayor']));
  });
});

describe('swapping quests midweek', () => {
  it('drops the first quest: only the new one is tracked, reported and paid', () => {
    let g = game(['trainingyard']);
    g = tick(g, SUN);
    const [first, second] = g.board.offers;
    g = doPickQuest(g, first, SUN);
    const WED = '2026-11-25';
    g = tick(g, WED);
    g = doPickQuest(g, second, WED);
    expect(g.board.active?.type).toBe(second.type);
    g = tick(g, NEXT_SUN);
    expect(g.board.history.map((h) => h.type)).toEqual([second.type]);
    const text = g.pending.events.map((e) => e.text).join(' ');
    expect(text).toContain(QUESTS[second.type].name);
    expect(text).not.toContain(QUESTS[first.type].name);
  });
});
