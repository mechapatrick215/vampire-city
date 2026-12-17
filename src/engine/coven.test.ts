import { describe, expect, it } from 'vitest';
import {
  canHireWitches,
  canRecruit,
  covenOpen,
  daysUntilWitches,
  doBuild,
  doDismissIntro,
  doHireWitches,
  doNameVillage,
  doRecruit,
  newGame,
  nextIntro,
  outpostOpen,
  recruitCost,
  simulateNight,
  tick,
  villageRecords,
  witchOutcome,
} from './game';
import { addDays } from './time';
import { canBuild, fallTown, standingSpecials } from './town';
import { RULES } from './rules';
import type { GameState, Town } from './types';

const DAY = '2026-12-01';

function game(town: Partial<Town> = {}, extra: Partial<GameState> = {}): GameState {
  const g = newGame(new Date('2026-11-21T12:00:00Z'), '2026-11-21');
  return { ...g, town: { ...g.town, roster: undefined, ...town }, ...extra };
}

describe('the Witch’s Coven', () => {
  it('opens the first time the town drops below 80, with the witch’s pop-up', () => {
    let g = tick(game({ population: 80 }), DAY);
    expect(g.covenFrom).toBeUndefined();
    g = tick({ ...g, town: { ...g.town, population: 79 } }, DAY);
    expect(g.covenFrom).toBe(DAY);
    expect(covenOpen(g, DAY)).toBe(true);
    const intro = nextIntro(g, DAY)!;
    expect(intro.giver).toBe('witch');
    expect(g.pending.events.some((e) => e.rule === 'coven')).toBe(true);
    // Stays open when the town grows again, and the pop-up only comes once.
    g = doDismissIntro(g, 'witch');
    g = tick({ ...g, town: { ...g.town, population: 70 } }, addDays(DAY, 3));
    expect(g.covenFrom).toBe(DAY);
    expect(nextIntro(g, addDays(DAY, 3))).toBeNull();
  });

  it('opens when a night takes the town below 80', () => {
    let g = game({ population: 81, vampires: 4, vampiresRevealed: true, gold: 0 });
    g = simulateNight(g, 75, new Date('2026-12-01T07:00:00Z'), DAY);
    expect(g.town.population).toBeLessThan(80);
    expect(g.covenFrom).toBe(DAY);
    expect(g.recaps.at(-1)!.events.some((e) => e.rule === 'coven')).toBe(true);
  });

  it('can only be built once the witch has come, ignores the special-building limit and makes recruiting cost 200', () => {
    const base = game({ population: 75, gold: 1000 });
    expect(() => doBuild(base, 'coven', DAY)).toThrow();
    let g = tick(base, DAY);
    expect(standingSpecials(g.town)).toBe(0);
    g = doBuild(g, 'coven', DAY);
    expect(g.town.gold).toBe(1000 - RULES.buildCosts.coven);
    expect(standingSpecials(g.town)).toBe(0);
    // A first special building still only needs 30 villagers.
    expect(canBuild(g.town, 'library').ok).toBe(true);
    expect(recruitCost(g)).toBe(200);
    expect(canBuild(g.town, 'coven').ok).toBe(false);
    g = { ...g, town: { ...g.town, population: 75 }, board: { ...g.board, mayorFrom: '2026-11-30' } };
    expect(canRecruit(g, DAY).ok).toBe(true);
    g = doRecruit(g, DAY);
    expect(g.town.gold).toBe(1000 - RULES.buildCosts.coven - 200);
  });

  it('survives a fall and never falls into disuse', () => {
    let g = tick(game({ population: 75, gold: 1000 }), DAY);
    g = doBuild(g, 'coven', DAY);
    const fallen = fallTown(g.town);
    expect(fallen.buildings.find((b) => b.kind === 'coven')!.status).toBe('active');
  });
});

describe('hiring witches', () => {
  function withCoven(town: Partial<Town> = {}): GameState {
    let g = tick(game({ population: 75, gold: 1000, vampires: 3, vampiresRevealed: true, azurite: 2 }), DAY);
    g = doBuild(g, 'coven', DAY);
    return { ...g, town: { ...g.town, ...town } };
  }

  it('needs the Coven, vampires in town and the fee; one hunt at a time', () => {
    expect(canHireWitches(game({ vampires: 2, vampiresRevealed: true, gold: 500 }), 'gold').ok).toBe(false);
    expect(canHireWitches(withCoven({ vampires: 0 }), 'gold').ok).toBe(false);
    expect(canHireWitches(withCoven({ gold: 99 }), 'gold')).toMatchObject({ ok: false, short: true });
    expect(canHireWitches(withCoven({ azurite: 0 }), 'azurite')).toMatchObject({ ok: false, short: true });
    const g = doHireWitches(withCoven(), 'gold', DAY);
    expect(g.town.gold).toBe(withCoven().town.gold - 100);
    expect(g.witches).toEqual({ paidOn: DAY, returnsOn: addDays(DAY, 2), paidWith: 'gold' });
    expect(daysUntilWitches(g, DAY)).toBe(2);
    expect(canHireWitches(g, 'azurite').ok).toBe(false);
    const a = doHireWitches(withCoven(), 'azurite', DAY);
    expect(a.town.azurite).toBe(1);
  });

  it('come back two days later and kill what the dice say', () => {
    for (let i = 0; i < 40; i++) {
      const day = addDays(DAY, i);
      for (const pay of ['gold', 'azurite'] as const) {
        let g = withCoven();
        g = doHireWitches({ ...g, pending: { minutes: 0, gold: 0, events: [] } }, pay, day);
        const kills = witchOutcome(g.witches!);
        g = tick(g, addDays(day, 1));
        expect(g.witches).not.toBeNull();
        g = tick(g, addDays(day, 2));
        expect(g.witches).toBeNull();
        expect(g.town.vampires).toBe(3 - kills);
        expect(g.pending.events.some((e) => e.rule === 'witches')).toBe(true);
        expect(g.intros!.some((x) => x.giver === 'witch' && x.heading === 'The witches are back')).toBe(true);
      }
    }
  });

  it('succeed about half the time for gold, three in four for azurite, with the odd critical of 2 or 3', () => {
    const count = (pay: 'gold' | 'azurite') => {
      const out = { miss: 0, one: 0, crit: 0 };
      for (let i = 0; i < 4000; i++) {
        const k = witchOutcome({ paidOn: addDays('2020-01-01', i), returnsOn: '', paidWith: pay });
        expect([0, 1, 2, 3]).toContain(k);
        if (k === 0) out.miss++;
        else if (k === 1) out.one++;
        else out.crit++;
      }
      return out;
    };
    const gold = count('gold');
    const az = count('azurite');
    expect(gold.miss / 4000).toBeGreaterThan(0.45);
    expect(gold.miss / 4000).toBeLessThan(0.55);
    expect(az.miss / 4000).toBeGreaterThan(0.2);
    expect(az.miss / 4000).toBeLessThan(0.3);
    const critShare = az.crit / (az.one + az.crit);
    expect(critShare).toBeGreaterThan(0.06);
    expect(critShare).toBeLessThan(0.14);
  });
});

describe('the Prospector’s Outpost', () => {
  it('opens the first time the town reaches 120, with Otho’s pop-up', () => {
    let g = tick(game({ population: 119 }), DAY);
    expect(g.prospectFrom).toBeUndefined();
    g = tick({ ...g, town: { ...g.town, population: 120 } }, DAY);
    expect(outpostOpen(g, DAY)).toBe(true);
    const intro = nextIntro(g, DAY)!;
    expect(intro.giver).toBe('otho');
    expect(intro.lines![0]).toMatch(/^I am Otho, dealer in precious metals/);
  });

  it('does not stop Otho introducing the Mine later', () => {
    let g = tick(game({ population: 120 }), DAY);
    g = doDismissIntro(g, 'otho');
    // Otho's Mine pop-up is queued the usual way once all five specials stand.
    const town = { ...g.town, population: 200, gold: 2000 };
    g = { ...g, town, othoFrom: undefined };
    for (const k of ['library', 'watchtower', 'temple', 'apothecary', 'trainingyard'] as const) g = doBuild(g, k, DAY);
    expect(g.othoFrom).toBe(addDays(DAY, 1));
    expect(g.intros!.filter((i) => i.giver === 'otho' && !i.seen && !i.lines)).toHaveLength(1);
  });

  it('brings back azurite about one day in ten, counting days the app was closed', () => {
    let g = tick(game({ population: 120, gold: 500 }), DAY);
    g = doBuild(g, 'outpost', DAY);
    expect(standingSpecials(g.town)).toBe(0);
    expect(g.town.azurite).toBe(0);
    g = tick(g, DAY);
    expect(g.town.azurite).toBe(0);
    g = tick(g, addDays(DAY, 600));
    // Only the last 60 days are rolled.
    expect(g.town.azurite).toBeGreaterThan(0);
    expect(g.town.azurite).toBeLessThan(15);
    expect(g.prospectedThrough).toBe(addDays(DAY, 600));
    expect(g.codex).toContain('lore-azurite');
    expect(g.codex).toContain('folk-otho');
    expect(fallTown(g.town).buildings.find((b) => b.kind === 'outpost')!.status).toBe('active');
  });
});

describe('the village chip', () => {
  it('names the village', () => {
    const g = doNameVillage(game(), '  Hollow   mere ');
    expect(g.villageName).toBe('Hollow mere');
    expect(() => doNameVillage(game(), '   ')).toThrow();
  });

  it('keeps records of the most and fewest villagers and the most vampires, through a fall', () => {
    let g = tick(game({ population: 90, vampires: 2, vampiresRevealed: true }), DAY);
    expect(villageRecords(g)).toEqual({ maxVillagers: 100, minVillagers: 90, maxVampires: 2 });
    g = tick({ ...g, town: { ...g.town, population: 130, vampires: 5 } }, DAY);
    g = tick({ ...g, town: { ...g.town, population: 60, vampires: 1 } }, DAY);
    expect(villageRecords(g)).toEqual({ maxVillagers: 130, minVillagers: 60, maxVampires: 5 });
    // A fall: the town drops to 0 and starts again at 100. The fall itself isn't a record low.
    g = { ...g, town: { ...g.town, population: 1, vampires: 3, greenStreak: 0 } };
    g = simulateNight(g, 50, new Date('2026-12-02T07:00:00Z'), '2026-12-02');
    expect(g.town.fallCount).toBe(1);
    expect(villageRecords(g)).toEqual({ maxVillagers: 130, minVillagers: 60, maxVampires: 5 });
  });
});

describe('prospectors and witches in town', () => {
  it('gives some villagers the prospector trade once the Outpost is built, and puts witches on the map but not the roster', async () => {
    const { crowdRoles, crowdSize, villagerRoles, COVEN_WITCHES } = await import('./villagers');
    const { rosterRoles, tradeLabel, syncRoster } = await import('./roster');
    let g = tick(game({ population: 120, gold: 1000 }), DAY);
    syncRoster(g.town, DAY);
    expect([...rosterRoles(g.town).values()]).not.toContain('outpost');
    g = doBuild(g, 'outpost', DAY);
    const roles = rosterRoles(g.town);
    const prospectors = g.town.roster!.filter((v) => roles.get(v.id) === 'outpost');
    expect(prospectors.length).toBeGreaterThan(0);
    expect(tradeLabel(prospectors[0], 'outpost')).toMatch(/ and prospector$/);
    const shown = crowdSize(g.town.population);
    expect(villagerRoles(g.town, shown)).toContain('outpost');

    // The Coven adds witches to the crowd on the map, after the villagers, and nobody on the roster becomes one.
    expect(crowdRoles(g.town, shown)).toHaveLength(shown);
    g = { ...g, town: { ...g.town, buildings: [...g.town.buildings, { id: 'cv', kind: 'coven', status: 'active', slot: 40 }] } };
    const crowd = crowdRoles(g.town, shown);
    expect(crowd).toHaveLength(shown + COVEN_WITCHES);
    expect(crowd.slice(shown).every((k) => k === 'coven')).toBe(true);
    expect(crowd.slice(0, shown)).not.toContain('coven');
    expect([...rosterRoles(g.town).values()]).not.toContain('coven');
    expect(g.town.roster).toHaveLength(g.town.population);
  });
});

describe('roster arrival dates', () => {
  it('re-dates villagers a pre-roster save named all at once, from the morning recaps', async () => {
    const { redateBackfilled } = await import('./game');
    const { syncRoster } = await import('./roster');
    const landed = '2026-11-28';
    let g = newGame(new Date('2026-11-28T12:00:00Z'), landed);
    const recap = (date: string, popBefore: number, popAfter: number) => ({
      id: `night-${date}`, date, workoutMinutes: 0, goldEarned: 0, popBefore, popAfter, vampBefore: 0, vampAfter: 0,
      vampiresHidden: true, events: [], dialogue: '', seen: true,
    });
    // Two green nights (+2 each), then 10 settlers from the ship before the 15th, then a night that lost 3.
    g.recaps.push(recap('2026-12-01', 100, 102), recap('2026-12-02', 102, 104), recap('2026-12-15', 114, 111));
    // A save from before the roster: no roster at all, no rosterDated flag.
    g = { ...g, town: { ...g.town, population: 111, roster: undefined, lost: undefined }, rosterDated: undefined };
    g = tick(g, '2026-12-17');
    const dates = g.town.roster!.map((v) => v.arrived);
    expect(dates).toHaveLength(111);
    expect(dates.filter((d) => d === '2026-12-15').length).toBeGreaterThan(5);
    expect(dates.filter((d) => d === landed).length).toBeGreaterThan(80);
    expect(g.rosterDated).toBe(true);

    // A roster made the old way (everyone on the landing date) is repaired once; villagers named since keep their date.
    const old = structuredClone(g);
    for (const v of old.town.roster!) v.arrived = landed;
    old.rosterDated = undefined;
    old.town.population += 2;
    syncRoster(old.town, '2026-12-17');
    const fixed = tick(old, '2026-12-17');
    const again = fixed.town.roster!.map((v) => v.arrived);
    expect(again.filter((d) => d === '2026-12-17')).toHaveLength(2);
    expect(again.filter((d) => d === '2026-12-15').length).toBeGreaterThan(5);
    // It doesn't run again.
    expect(tick(fixed, '2026-12-18').town.roster).toEqual(fixed.town.roster);

    // A new game's roster is right from the start and is left alone.
    const fresh = newGame(new Date('2026-11-28T12:00:00Z'), landed);
    expect(fresh.rosterDated).toBe(true);
    redateBackfilled(fresh, landed, '2026-12-17');
    expect(fresh.town.roster!.every((v) => v.arrived === landed)).toBe(true);
  });
});

describe('villager talk about witches and prospectors', () => {
  it('has lines for both and mixes them in only while they are in town', async () => {
    const { parseComments, pickComment } = await import('./chatter');
    const fs = await import('node:fs');
    const book = parseComments(fs.readFileSync('src/content/villager-comments.md', 'utf8'));
    expect(book.town.witches).toHaveLength(10);
    expect(book.town.prospectors).toHaveLength(10);
    const said = (topics: ('witches' | 'prospectors')[]) => {
      const kinds = new Set<string>();
      let seed = 1;
      const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 400; i++) kinds.add(pickComment(book, 'villager', { color: 'green', today: '2026-12-15', news: [], count: i, topics }, rng)!.kind);
      return kinds;
    };
    expect(said([])).toEqual(new Set(['mood']));
    expect(said(['witches'])).toEqual(new Set(['mood', 'witches']));
    expect(said(['witches', 'prospectors'])).toEqual(new Set(['mood', 'witches', 'prospectors']));
  });
});
