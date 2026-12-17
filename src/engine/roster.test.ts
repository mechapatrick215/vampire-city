import { describe, expect, it } from 'vitest';
import { newGame, simulateNight, tick } from './game';
import { resolveNight } from './night';
import { addVillagers, rosterRoles, shortDate, tradeLabel, villagerStory } from './roster';
import { fallTown, newTown } from './town';
import type { GameState, Town } from './types';

const now = new Date('2026-12-15T12:00:00Z');
const DAY = '2026-12-15';

const withBuilding = (t: Town, kind: any, status: any = 'active'): Town => ({
  ...t,
  buildings: [...t.buildings, { id: kind, kind, status, slot: 99 }],
});

function haunted(g: GameState, vampires: number): GameState {
  return { ...g, town: { ...g.town, vampires, vampiresRevealed: true, redWarnings: 3 } };
}

describe('villager roster', () => {
  it('a new game names every settler, men and women, arriving the first day', () => {
    const g = newGame(now, DAY);
    const r = g.town.roster!;
    expect(r.length).toBe(100);
    expect(r.every((v) => /^\S+ \S+$/.test(v.name) && v.job && v.arrived === DAY)).toBe(true);
    // short enough for one roster line
    expect(r.filter((v) => v.name.length > 14).length).toBeLessThanOrEqual(2);
    expect(r.some((v) => v.female)).toBe(true);
    expect(r.some((v) => !v.female)).toBe(true);
    expect(new Set(r.map((v) => v.id)).size).toBe(100);
  });

  it('is the same every time: names and stories come from each villager\u2019s own dice', () => {
    expect(newGame(now, DAY).town.roster).toEqual(newGame(now, DAY).town.roster);
    const v = newGame(now, DAY).town.roster![7];
    expect(villagerStory(v)).toBe(villagerStory({ ...v }));
  });

  it('stories are two sentences with the right pronouns', () => {
    for (const v of newGame(now, DAY).town.roster!) {
      const s = villagerStory(v);
      expect(s).not.toMatch(/[{}]/);
      expect(s.split(/(?<=\.) /).length).toBe(2);
      if (v.female) expect(s).not.toMatch(/\b(He|he|his|him)\b/);
      else expect(s).not.toMatch(/\b(She|she|her)\b/);
    }
  });

  it('no two living villagers share a pair of story details, even in a big town', () => {
    const t = newTown();
    t.roster = [];
    addVillagers(t, 300, DAY);
    const pairs = t.roster.map((v) => v.story!.join('+'));
    expect(new Set(pairs).size).toBe(300);
    // the first hundred use every physical feature before repeating any sentence much
    const first = t.roster.slice(0, 100).flatMap((v) => v.story!);
    const counts = new Map<string, number>();
    for (const k of first) counts.set(k, (counts.get(k) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
    expect(new Set(first.filter((k) => k.startsWith('feature:'))).size).toBeGreaterThanOrEqual(40);
    // beards and bald heads are for men only
    for (const v of t.roster) if (v.female) expect(villagerStory(v)).not.toMatch(/beard|bald/);
  });

  it('older saves get stories when the game opens', () => {
    const g = newGame(now, DAY);
    for (const v of g.town.roster!) delete v.story;
    const r = tick(g, DAY).town.roster!;
    expect(r.every((v) => v.story?.length === 2)).toBe(true);
    expect(new Set(r.map((v) => v.story!.join('+'))).size).toBe(r.length);
  });

  it('green-night newcomers join the roster with that date', () => {
    const t = newTown();
    addVillagers(t, 100, '2026-12-01');
    const r = resolveNight(t, 90, '2026-12-02');
    expect(r.town.roster!.length).toBe(102);
    expect(r.town.roster!.slice(-2).every((v) => v.arrived === '2026-12-02')).toBe(true);
  });

  it('the vampires take named villagers: off the roster, into the record and the morning recap', () => {
    let g = haunted(newGame(now, DAY), 3);
    const before = new Set(g.town.roster!.map((v) => v.name));
    g = simulateNight(g, 50, now, '2026-12-16');
    const recap = g.recaps[g.recaps.length - 1];
    expect(g.town.population).toBe(97);
    expect(g.town.roster!.length).toBe(97);
    expect(recap.taken!.length).toBe(3);
    expect(g.town.lost).toEqual(recap.taken);
    for (const d of recap.taken!) {
      expect(before.has(d.name)).toBe(true);
      expect(g.town.roster!.some((v) => v.name === d.name)).toBe(false);
      expect(d.died).toBe('2026-12-16');
      expect(d.arrived).toBe(DAY);
    }
  });

  it('a quiet night names nobody', () => {
    const g = simulateNight(newGame(now, DAY), 90, now, '2026-12-16');
    expect(g.recaps[g.recaps.length - 1].taken).toBeUndefined();
    expect(g.town.lost ?? []).toEqual([]);
  });

  it('the record of the lost survives a fall, and the new settlers get new names', () => {
    let g = haunted(newGame(now, DAY), 3);
    g = { ...g, town: { ...g.town, population: 2, roster: g.town.roster!.slice(0, 2) } };
    g = simulateNight(g, 50, now, '2026-12-16');
    expect(g.town.fallCount).toBe(1);
    expect(g.town.lost!.length).toBe(2);
    expect(g.town.roster!.length).toBe(100);
    expect(g.town.roster!.every((v) => v.arrived === '2026-12-16')).toBe(true);
    expect(fallTown(g.town).lost).toEqual(g.town.lost);
  });

  it('older saves get a roster the next time the game opens, arriving on landing day', () => {
    const g = newGame(now, '2026-11-20');
    const old: GameState = { ...g, town: { ...g.town, population: 112 } };
    delete old.town.roster;
    const t = tick(old, DAY).town;
    expect(t.roster!.length).toBe(112);
    expect(t.roster!.every((v) => v.arrived === '2026-11-20')).toBe(true);
  });

  it('second trades follow the active special buildings and go away in disuse', () => {
    const t = newTown();
    addVillagers(t, 112, DAY);
    expect(rosterRoles(t).size).toBe(0);
    const tower = withBuilding(t, 'watchtower');
    const roles = rosterRoles(tower);
    expect(roles.size).toBeGreaterThan(0);
    expect([...roles.values()].every((k) => k === 'watchtower')).toBe(true);
    // the same people keep the job
    expect([...rosterRoles(tower).keys()]).toEqual([...roles.keys()]);
    expect(rosterRoles(withBuilding(t, 'watchtower', 'disused')).size).toBe(0);
    const v = t.roster!.find((x) => roles.has(x.id))!;
    expect(tradeLabel(v, 'watchtower')).toBe(`${v.job} and watchman`);
  });

  it('short dates read like 9 Dec 26', () => {
    expect(shortDate('2026-12-09')).toBe('9 Dec 26');
    expect(shortDate('2026-11-20')).toBe('20 Nov 26');
  });
});

describe('who says a villager comment', () => {
  it('is a villager from the roster, matching the speaker where it can', async () => {
    const { speakerName } = await import('./roster');
    const t = withBuilding(newTown(), 'watchtower');
    addVillagers(t, 112, DAY);
    const names = new Set(t.roster!.map((v) => v.name));
    const watch = new Set(t.roster!.filter((v) => rosterRoles(t).get(v.id) === 'watchtower').map((v) => v.name));
    for (let i = 0; i < 30; i++) {
      const r = () => (i + 0.5) / 30;
      expect(names.has(speakerName(t, null, true, r)!)).toBe(true);
      expect(t.roster!.find((v) => v.name === speakerName(t, null, true, r))!.female).toBe(true);
      expect(watch.has(speakerName(t, 'watchtower', null, r)!)).toBe(true);
    }
    expect(speakerName(newTown(), null, null, Math.random)).toBeNull();
  });
});

describe('arrival dates for saves that got their roster late', () => {
  const recap = (date: string, ...texts: string[]): any => ({ id: `r-${date}`, date, events: texts.map((text) => ({ text })) });

  it('settlers who came before the roster get the day they really arrived', () => {
    const g = newGame(now, '2026-11-28');
    const old: GameState = {
      ...g,
      town: { ...g.town, population: 114 },
      recaps: [
        ...g.recaps,
        recap('2026-12-01', 'Sleep performance 90%: a green night.', '+2 villagers arrived.'),
        recap('2026-12-14', 'The ship is back: 10 new settlers joined the town.', 'Sleep performance 90%: a green night.', '+2 villagers arrived.'),
      ],
    };
    delete old.town.roster;
    delete old.town.rosterDated;
    const t = tick(old, '2026-12-17').town;
    const count = (d: string) => t.roster!.filter((v) => v.arrived === d).length;
    expect(count('2026-12-14')).toBe(12);
    expect(count('2026-12-01')).toBe(2);
    expect(count('2026-11-28')).toBe(100);
    // done once: a later open changes nothing
    expect(tick({ ...old, town: t }, '2026-12-18').town.roster).toEqual(t.roster);
  });

  it('a save that already got its roster with everyone on landing day is fixed too', () => {
    const g = newGame(now, '2026-11-28');
    const t0 = { ...g.town, population: 110, roster: [] as any[] };
    addVillagers(t0, 110, '2026-11-28');
    delete (t0 as any).rosterDated;
    const old: GameState = { ...g, town: t0, recaps: [...g.recaps, recap('2026-12-14', 'The ship is back: 10 new settlers joined the town.')] };
    const t = tick(old, '2026-12-17').town;
    expect(t.roster!.filter((v) => v.arrived === '2026-12-14').length).toBe(10);
  });

  it('new games are left alone', () => {
    let g = newGame(now, DAY);
    g = simulateNight(g, 90, now, '2026-12-16');
    expect(g.town.rosterDated).toBe(true);
    expect(tick(g, '2026-12-17').town.roster).toEqual(g.town.roster);
  });
});
