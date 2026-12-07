import { describe, expect, it } from 'vitest';
import { resolveNight } from './night';
import { colorFor, questReward } from './rules';
import { build, canBuild, fallTown, newTown, populationCap, restore } from './town';
import { applySync, doPickQuest, newGame, replayNight, simulateNight, tick } from './game';
import { easierOffer, newBoard, payout, questProgress, refreshBoard, canChoose } from './quests';
import { mondayOf, questWeekFor, localDate } from './time';
import type { SleepRecord, Town, WorkoutRecord } from './types';
import { lineCount } from './dialogue';
import { villagerRoles } from './villagers';

const withBuilding = (t: Town, kind: any): Town => ({ ...t, buildings: [...t.buildings, { id: kind, kind, status: 'active', slot: 99 }] });

function nightsFor(t: Town, perfs: number[], start = 1) {
  let town = t;
  const all = [];
  for (let i = 0; i < perfs.length; i++) {
    const r = resolveNight(town, perfs[i], `2026-01-${String(start + i).padStart(2, '0')}`);
    all.push(r);
    town = r.town;
  }
  return { town, all };
}

describe('sleep colour', () => {
  it('uses the doc thresholds', () => {
    expect(colorFor(85)).toBe('green');
    expect(colorFor(84.9)).toBe('amber');
    expect(colorFor(70)).toBe('amber');
    expect(colorFor(69.9)).toBe('red');
  });
});

describe('starting state', () => {
  it('matches the doc', () => {
    const t = newTown();
    expect(t.population).toBe(100);
    expect(populationCap(t)).toBe(150);
    expect(t.gold).toBe(0);
    expect(t.vampires).toBe(0);
    expect(t.buildings.map((b) => b.kind).sort()).toEqual(['dock', 'dwelling', 'dwelling', 'dwelling', 'forestedge', 'townhall']);
  });
});

describe('green nights', () => {
  it('grow the town by 2 up to the cap', () => {
    expect(resolveNight(newTown(), 90, '2026-01-01').town.population).toBe(102);
    const full = { ...newTown(), population: 149 };
    expect(resolveNight(full, 90, '2026-01-01').town.population).toBe(150);
    const capped = { ...newTown(), population: 150 };
    expect(resolveNight(capped, 90, '2026-01-01').town.population).toBe(150);
  });
});

describe('vampires', () => {
  it('stay hidden for two red nights and appear on the third', () => {
    const { all, town } = nightsFor(newTown(), [50, 50, 50]);
    expect(all[0].town.vampiresRevealed).toBe(false);
    expect(all[1].town.redWarnings).toBe(2);
    expect(town.vampiresRevealed).toBe(true);
    expect(town.vampires).toBe(1);
    expect(town.population).toBe(100); // the new vampire bites from the next bad night
  });

  it('add one per red night and cost one villager per vampire on amber or red nights', () => {
    const t: Town = { ...newTown(), vampiresRevealed: true, vampires: 3, redWarnings: 3 };
    const red = resolveNight(t, 50, '2026-01-01').town;
    expect(red.vampires).toBe(4);
    expect(red.population).toBe(97);
    const amber = resolveNight(t, 75, '2026-01-01').town;
    expect(amber.vampires).toBe(3);
    expect(amber.population).toBe(97);
  });

  it('are driven out by green streaks', () => {
    const t: Town = { ...newTown(), vampiresRevealed: true, vampires: 10, redWarnings: 3 };
    const { all } = nightsFor(t, [90, 90, 90, 90]);
    const removed = all.map((r, i) => (i === 0 ? 10 : all[i - 1].town.vampires) - r.town.vampires);
    expect([0, 1]).toContain(removed[0]);
    expect(removed[1]).toBe(1);
    expect([1, 2]).toContain(removed[2]);
    expect([1, 2]).toContain(removed[3]);
  });

  it('first green night removes one about half the time, 75% with an Apothecary', () => {
    const base: Town = { ...newTown(), vampiresRevealed: true, vampires: 5, redWarnings: 3 };
    const apo = withBuilding(base, 'apothecary');
    let a = 0;
    let b = 0;
    for (let i = 0; i < 2000; i++) {
      if (resolveNight(base, 90, `s${i}`).town.vampires === 4) a++;
      if (resolveNight({ ...apo, population: 150 }, 90, `s${i}`).town.vampires === 4) b++;
    }
    expect(a / 2000).toBeGreaterThan(0.45);
    expect(a / 2000).toBeLessThan(0.55);
    expect(b / 2000).toBeGreaterThan(0.7);
    expect(b / 2000).toBeLessThan(0.8);
  });

  it('Temple turns about half of red nights into amber for vampires', () => {
    const t = withBuilding({ ...newTown(), vampiresRevealed: true, vampires: 2, redWarnings: 3 }, 'temple');
    let saved = 0;
    for (let i = 0; i < 2000; i++) if (resolveNight(t, 40, `t${i}`).town.vampires === 2) saved++;
    expect(saved / 2000).toBeGreaterThan(0.45);
    expect(saved / 2000).toBeLessThan(0.55);
  });

  it('Watchtower sometimes halves losses', () => {
    const t = withBuilding({ ...newTown(), vampiresRevealed: true, vampires: 4, redWarnings: 3 }, 'watchtower');
    const results = new Set<number>();
    for (let i = 0; i < 200; i++) results.add(resolveNight(t, 75, `w${i}`).town.population);
    expect([...results].sort()).toEqual([96, 98]);
  });
});

describe('the fall', () => {
  it('restarts from the starting state and leaves ruins behind', () => {
    let t: Town = { ...newTown(), gold: 500, population: 120 };
    t = build(t, 'watchtower', 'w1');
    t = build(t, 'dwelling', 'd4');
    t = { ...t, population: 2, vampires: 5, vampiresRevealed: true, redWarnings: 3 };
    const r = resolveNight(t, 50, '2026-01-01');
    expect(r.fell).toBe(true);
    expect(r.town.population).toBe(100);
    expect(r.town.gold).toBe(0);
    expect(r.town.vampires).toBe(0);
    expect(r.town.vampiresRevealed).toBe(false);
    expect(r.town.fallCount).toBe(1);
    const ruins = r.town.buildings.filter((b) => b.status === 'ruin').map((b) => b.kind).sort();
    expect(ruins).toEqual(['dwelling', 'watchtower']);
    expect(populationCap(r.town)).toBe(150);
  });

  it('ruins restore for 40 gold', () => {
    let t = fallTown(build({ ...newTown(), gold: 150, population: 150 }, 'temple', 'tp'));
    t = { ...t, gold: 40 };
    t = restore(t, 'tp');
    expect(t.gold).toBe(0);
    expect(t.buildings.find((b) => b.id === 'tp')!.status).toBe('active');
  });
});

describe('disuse', () => {
  it('can hit a special building when there are fewer than 15 villagers each', () => {
    let t: Town = { ...newTown(), population: 40 };
    for (const k of ['watchtower', 'temple', 'apothecary'] as const) t = withBuilding(t, k);
    let hits = 0;
    for (let i = 0; i < 400; i++) if (resolveNight(t, 75, `d${i}`).town.buildings.some((b) => b.status === 'disused' && b.kind !== 'dwelling')) hits++;
    expect(hits / 400).toBeGreaterThan(0.4);
    expect(hits / 400).toBeLessThan(0.6);
  });

  it('never happens at 15 or more per building', () => {
    const t = withBuilding(withBuilding({ ...newTown(), population: 100 }, 'temple'), 'library');
    for (let i = 0; i < 200; i++) expect(resolveNight(t, 75, `d${i}`).town.buildings.every((b) => b.status === 'active')).toBe(true);
  });

  it('only takes a dwelling if everyone still fits, and never the last', () => {
    const t: Town = { ...newTown(), population: 100 };
    for (let i = 0; i < 200; i++) expect(resolveNight(t, 75, `x${i}`).town.buildings.every((b) => b.status === 'active')).toBe(true);
    const small: Town = { ...newTown(), population: 99 };
    let hits = 0;
    for (let i = 0; i < 400; i++) if (resolveNight(small, 75, `y${i}`).town.buildings.some((b) => b.status === 'disused')) hits++;
    expect(hits).toBeGreaterThan(150);
    const one: Town = { ...newTown(), population: 1, buildings: newTown().buildings.filter((b) => b.id !== 'start-4' && b.id !== 'start-5') };
    for (let i = 0; i < 200; i++) expect(resolveNight(one, 75, `z${i}`).town.buildings.every((b) => b.status === 'active')).toBe(true);
  });
});

describe('building', () => {
  it('prices each building, one of each special, dwellings add 50 cap', () => {
    let t: Town = { ...newTown(), gold: 1000, population: 150 };
    t = build(t, 'dwelling', 'd4');
    expect(populationCap(t)).toBe(200);
    expect(t.gold).toBe(900);
    t = build(t, 'library', 'l');
    expect(t.gold).toBe(850);
    expect(() => build(t, 'library', 'l2')).toThrow();
    for (const [k, cost] of [['watchtower', 75], ['trainingyard', 125], ['apothecary', 125], ['temple', 150]] as const) {
      const before = t.gold;
      t = build(t, k, k);
      expect(before - t.gold).toBe(cost);
    }
  });

  it('allows one dwelling more than the population needs', () => {
    // 100 villagers need 2 dwellings: the starting 3 already include the spare.
    expect(canBuild({ ...newTown(), gold: 500 }, 'dwelling').ok).toBe(false);
    // 120 need 3, so a 4th is allowed but not a 5th.
    let t: Town = { ...newTown(), gold: 500, population: 120 };
    expect(canBuild(t, 'dwelling').ok).toBe(true);
    t = build(t, 'dwelling', 'd4');
    expect(canBuild(t, 'dwelling').ok).toBe(false);
    // Ruins don't count against the limit.
    t = { ...t, buildings: t.buildings.map((b) => (b.id === 'd4' ? { ...b, status: 'ruin' as const } : b)) };
    expect(canBuild(t, 'dwelling').ok).toBe(true);
    expect(canBuild({ ...newTown(), gold: 99, population: 120 }, 'dwelling').noGold).toBe(true);
  });

  it('needs 30 villagers per special building, and 200 for the Mine', () => {
    let t: Town = { ...newTown(), gold: 2000, population: 101 };
    for (const k of ['library', 'watchtower', 'temple'] as const) t = build(t, k, k);
    const fourth = canBuild(t, 'apothecary');
    expect(fourth.ok).toBe(false);
    expect(fourth.noGold).toBeUndefined();
    expect(fourth.reason).toContain('120 villagers');
    t = { ...t, population: 120 };
    t = build(t, 'apothecary', 'apothecary');
    expect(canBuild(t, 'trainingyard').ok).toBe(false);
    expect(canBuild({ ...t, population: 150 }, 'trainingyard').ok).toBe(true);
    expect(canBuild({ ...t, population: 199 }, 'mine').reason).toContain('200 villagers');
    expect(canBuild({ ...t, population: 200 }, 'mine').ok).toBe(true);
    // Dwellings are not gated by this rule.
    expect(canBuild({ ...newTown(), gold: 500, population: 120 }, 'dwelling').ok).toBe(true);
  });

  it('does not count ruins toward the next special', () => {
    let t: Town = { ...newTown(), gold: 2000, population: 150 };
    for (const k of ['library', 'watchtower', 'temple', 'apothecary'] as const) t = build(t, k, k);
    // After a fall the four are ruins, so a new Barracks is only the first standing special: 30 villagers.
    t = { ...fallTown(t), gold: 500 };
    expect(canBuild({ ...t, population: 30 }, 'trainingyard').ok).toBe(true);
    expect(canBuild({ ...t, population: 29 }, 'trainingyard').ok).toBe(false);
  });

  it('lets a ruin be restored below the population gate', () => {
    let t: Town = { ...newTown(), gold: 1000, population: 150 };
    t = build(t, 'temple', 'tp');
    t = { ...fallTown(t), gold: 100 };
    expect(t.population).toBeLessThan(150);
    expect(restore(t, 'tp').buildings.find((b) => b.id === 'tp')?.status).toBe('active');
  });
});

describe('quests', () => {
  it('pay 20/30/40 for default quests and 25/40/55 for building quests', () => {
    expect([0, 1, 2].map((l) => questReward('minutes', l))).toEqual([20, 30, 40]);
    expect([0, 1, 2].map((l) => questReward('days', l))).toEqual([20, 30, 40]);
    expect(questReward('long', 3)).toBe(50);
    for (const t of ['weight', 'reading', 'clean', 'scripture', 'strain'] as const) expect([0, 1, 2].map((l) => questReward(t, l))).toEqual([25, 40, 55]);
  });

  it('pay a third at 50% and in full at 100%, +20% with a Barracks', () => {
    expect(payout(60, 0.49, false)).toBe(0);
    expect(payout(60, 0.5, false)).toBe(20);
    expect(payout(60, 1, false)).toBe(60);
    expect(payout(60, 1, true)).toBe(72);
  });

  it('give special building quests the same +20% with a Barracks', () => {
    expect([25, 40, 55].map((r) => payout(r, 1, true, 'reading'))).toEqual([30, 48, 66]);
    expect(payout(55, 1, false, 'strain')).toBe(55);
    expect(payout(40, 1, true, 'days')).toBe(48);
  });

  it('count workout days with 15+ minutes', () => {
    const ws = [
      { id: '1', date: '2026-11-23', minutes: 20, gold: 20, sport: 'run' },
      { id: '2', date: '2026-11-24', minutes: 10, gold: 10, sport: 'run' },
      { id: '3', date: '2026-11-24', minutes: 10, gold: 10, sport: 'run' },
      { id: '4', date: '2026-11-25', minutes: 5, gold: 5, sport: 'run' },
      { id: '5', date: '2026-11-29', minutes: 60, gold: 30, sport: 'run' }, // next week's Sunday
      { id: '6', date: '2026-11-22', minutes: 60, gold: 30, sport: 'run' }, // this week's Sunday
    ];
    expect(questProgress({ type: 'days', target: 4, weekStart: '2026-11-22' }, ws).value).toBe(3);
    expect(questProgress({ type: 'minutes', target: 150, weekStart: '2026-11-22' }, ws).value).toBe(105);
  });

  it('auto-start the easier offer, lock swaps after Wednesday and pay out on Sunday', () => {
    let board = newBoard('2026-11-23'); // Monday
    let r = refreshBoard(board, '2026-11-23', [], false);
    expect(r.board.active).not.toBeNull();
    expect(r.board.active!.type).toBe(easierOffer(board.offers).type);
    board = r.board;
    expect(canChoose(board, '2026-11-25').ok).toBe(true); // Wednesday
    expect(canChoose(board, '2026-11-26').ok).toBe(false); // Thursday
    const ws = ['2026-11-22', '2026-11-24', '2026-11-26', '2026-11-28'].map((date, i) => ({ id: `${i}`, date, minutes: 75, gold: 37, sport: 'run' }));
    r = refreshBoard(board, '2026-11-29', ws, false); // Sunday
    expect(r.result?.outcome).toBe('complete');
    expect(r.gold).toBe(board.active!.reward);
    expect(r.board.weekStart).toBe('2026-11-29');
    expect(r.board.active).toBeNull();
    expect(r.board.unlocked[board.active!.type]).toBe(1);
  });
});

describe('time', () => {
  it('works out quest weeks and local dates', () => {
    expect(mondayOf('2026-11-29')).toBe('2026-11-23');
    expect(questWeekFor('2026-11-29')).toBe('2026-11-29');
    expect(questWeekFor('2026-11-28')).toBe('2026-11-22');
    expect(localDate('2026-11-29T03:00:00.000Z', '-05:00')).toBe('2026-11-28');
  });
});

describe('sync', () => {
  const now = new Date('2026-11-25T14:00:00Z');
  const sleep = (id: string, end: string, performance: number, extra: Partial<SleepRecord> = {}): SleepRecord => ({
    id,
    start: new Date(Date.parse(end) - 8 * 3600_000).toISOString(),
    end,
    tzOffset: '-05:00',
    nap: false,
    scored: true,
    performance,
    ...extra,
  });
  const workout = (id: string, start: string, minutes: number): WorkoutRecord => ({
    id,
    start,
    end: new Date(Date.parse(start) + minutes * 60_000).toISOString(),
    tzOffset: '-05:00',
    sport: 'running',
  });

  it('credits gold every day including Sunday, ignores naps, and never double counts', () => {
    const g = newGame(new Date('2026-11-21T12:00:00Z'), '2026-11-21');
    const input = {
      sleeps: [sleep('s1', '2026-11-24T12:00:00Z', 90), sleep('nap', '2026-11-24T20:00:00Z', 30, { nap: true }), sleep('u', '2026-11-25T12:00:00Z', 30, { scored: false })],
      workouts: [workout('w1', '2026-11-23T17:00:00Z', 30), workout('sun', '2026-11-22T17:00:00Z', 45)],
    };
    const a = applySync(g, input, now, '2026-11-25');
    expect(a.town.gold).toBe(37); // 30 minutes = 15 gold, plus 22 for the 45-minute Sunday workout
    expect(a.nights.length).toBe(1);
    expect(a.town.population).toBe(102);
    const b = applySync(a, input, now, '2026-11-25');
    expect(b.town.gold).toBe(a.town.gold);
    expect(b.nights.length).toBe(1);
  });

  it('replays a night with the same result', () => {
    let g = newGame(now, '2026-11-25');
    g = { ...g, town: { ...g.town, vampires: 4, vampiresRevealed: true, redWarnings: 3 } };
    g = simulateNight(g, 90, now, '2026-11-25');
    const replay = replayNight(g.nights[0])!;
    expect(replay.town).toEqual(g.town);
  });

  it('lets the player pick a quest and keeps it after a tick', () => {
    let g = newGame(now, '2026-11-25');
    g = tick(g, '2026-11-25');
    const other = g.board.offers.find((o) => o.type !== g.board.active?.type) || g.board.offers[1];
    g = doPickQuest(g, other, '2026-11-25');
    expect(g.board.active!.type).toBe(other.type);
    expect(tick(g, '2026-11-26').board.active!.type).toBe(other.type);
  });
});

describe('dialogue', () => {
  it('has 30 to 50 lines', () => {
    expect(lineCount()).toBeGreaterThanOrEqual(30);
    expect(lineCount()).toBeLessThanOrEqual(50);
  });
});

describe('building villagers', () => {
  it('none without special buildings', () => {
    expect(villagerRoles(newTown(), 12).every((r) => r === null)).toBe(true);
  });
  it('an active temple brings a few priests', () => {
    const roles = villagerRoles(withBuilding(newTown(), 'temple'), 24);
    expect(roles.filter((r) => r === 'temple').length).toBe(3);
    expect(roles.filter((r) => r === null).length).toBe(21);
  });
  it('a disused or ruined building brings none', () => {
    const t = withBuilding(newTown(), 'trainingyard');
    const disused: Town = { ...t, buildings: t.buildings.map((b) => (b.kind === 'trainingyard' ? { ...b, status: 'disused' } : b)) };
    const ruin: Town = { ...t, buildings: t.buildings.map((b) => (b.kind === 'trainingyard' ? { ...b, status: 'ruin' } : b)) };
    expect(villagerRoles(disused, 24).some((r) => r)).toBe(false);
    expect(villagerRoles(ruin, 24).some((r) => r)).toBe(false);
  });
  it('all five buildings show, and ordinary villagers stay at least half', () => {
    let t = newTown();
    for (const k of ['temple', 'trainingyard', 'watchtower', 'library', 'apothecary']) t = withBuilding(t, k);
    for (const n of [2, 5, 13, 24]) {
      const roles = villagerRoles(t, n);
      expect(roles.length).toBe(n);
      expect(roles.filter((r) => r === null).length).toBeGreaterThanOrEqual(Math.ceil(n / 2));
    }
    expect(new Set(villagerRoles(t, 24).filter(Boolean)).size).toBe(5);
  });
});
