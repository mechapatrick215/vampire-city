import { describe, expect, it } from 'vitest';
import { doDismissMorale, moraleNewsDue, newGame, simulateNight, tick } from './game';
import { moraleFor } from './morale';
import { resolveNight } from './night';
import { addVillagers } from './roster';
import { fallTown, newTown, populationCap } from './town';
import type { Color, GameState, Town } from './types';

const now = new Date('2026-12-15T12:00:00Z');
const DAY = '2026-12-15';
const PERF: Record<Color, number> = { green: 90, amber: 75, red: 50 };

function town(moons: Color[], morale: Town['morale'], extra: Partial<Town> = {}): Town {
  const t = { ...newTown(), moons, morale, ...extra };
  addVillagers(t, t.population, DAY);
  return t;
}

function nights(g: GameState, colors: Color[]): GameState {
  for (const c of colors) g = simulateNight(g, PERF[c], now, DAY);
  return g;
}

describe('morale', () => {
  it('follows the colour with 4 or more of the last 7 moons, and otherwise holds', () => {
    expect(moraleFor(['green', 'green', 'green', 'green', 'red', 'red', 'red'], 'low')).toBe('high');
    expect(moraleFor(['red', 'red', 'red', 'red', 'green', 'green', 'green'], 'high')).toBe('low');
    expect(moraleFor(['amber', 'amber', 'amber', 'amber', 'green', 'green', 'green'], 'high')).toBe('medium');
    expect(moraleFor(['green', 'green', 'green', 'red', 'red', 'red', 'amber'], 'low')).toBe('low');
    expect(moraleFor(['green', 'green', 'green', 'red', 'red', 'red', 'amber'], 'high')).toBe('high');
    // only the last 7 count
    expect(moraleFor(['green', 'green', 'green', 'green', 'red', 'amber', 'amber', 'red', 'red'], 'medium')).toBe('medium');
  });

  it('a new game starts at medium with no moons', () => {
    const g = newGame(now, DAY);
    expect(g.town.morale).toBe('medium');
    expect(g.town.moons).toEqual([]);
  });

  it('older saves get morale from the nights they remember, with no splash', () => {
    let g = nights(newGame(now, DAY), ['green', 'green', 'green', 'green']);
    const old = { ...g, town: { ...g.town } };
    delete old.town.moons;
    delete old.town.morale;
    delete old.moraleNews;
    g = tick(old, DAY);
    expect(g.town.moons).toEqual(['green', 'green', 'green', 'green']);
    expect(g.town.morale).toBe('high');
    expect(moraleNewsDue(g)).toBeNull();
  });

  it('keeps the last 7 moons and morale through a fall', () => {
    const t = fallTown(town(['red', 'red', 'red', 'red'], 'low'));
    expect(t.moons).toEqual(['red', 'red', 'red', 'red']);
    expect(t.morale).toBe('low');
  });

  it('the 4th green night raises morale and queues the splash once', () => {
    let g = nights(newGame(now, DAY), ['green', 'green', 'green']);
    expect(g.town.morale).toBe('medium');
    expect(moraleNewsDue(g)).toBeNull();
    g = nights(g, ['green']);
    expect(g.town.morale).toBe('high');
    expect(moraleNewsDue(g)).toMatchObject({ from: 'medium', to: 'high' });
    expect(g.recaps.at(-1)!.events.some((e) => e.text === 'Morale rose to high.')).toBe(true);
    g = doDismissMorale(g);
    expect(moraleNewsDue(g)).toBeNull();
  });

  it('changes that cancel out before the app is opened show no splash, and two steps show one', () => {
    let g = nights(newGame(now, DAY), ['red', 'red', 'red', 'red']);
    expect(moraleNewsDue(g)).toMatchObject({ from: 'medium', to: 'low' });
    g = nights(g, ['amber', 'amber', 'amber', 'amber']);
    expect(g.town.morale).toBe('medium');
    expect(moraleNewsDue(g)).toBeNull();
    g = nights(g, ['red', 'red', 'red', 'red', 'green', 'green', 'green', 'green']);
    // medium -> low -> high while away: one splash, from medium to high
    expect(moraleNewsDue(g)).toMatchObject({ from: 'medium', to: 'high' });
  });

  it('on low morale, about a quarter of nights see 1 to 5 villagers leave, with no record at the Town Hall', () => {
    let hits = 0;
    for (let i = 0; i < 400; i++) {
      const t = town(['red', 'red', 'red', 'red', 'red', 'red'], 'low');
      const r = resolveNight(t, PERF.red, `2026-12-15#${i}`);
      const gone = t.population - r.town.population;
      if (r.left.length) {
        hits++;
        expect(gone).toBe(r.left.length);
        expect(r.left.length).toBeGreaterThanOrEqual(1);
        expect(r.left.length).toBeLessThanOrEqual(5);
        expect(r.town.roster!.length).toBe(r.town.population);
        expect(r.town.lost ?? []).toEqual([]);
        expect(r.events.some((e) => e.rule === 'morale' && e.tone === 'bad')).toBe(true);
      } else {
        expect(gone).toBe(0);
      }
    }
    expect(hits).toBeGreaterThan(70);
    expect(hits).toBeLessThan(130);
  });

  it('leaving never empties the town', () => {
    for (let i = 0; i < 200; i++) {
      const t = town(['red', 'red', 'red', 'red'], 'low', { population: 1 });
      t.roster = t.roster!.slice(0, 1);
      const r = resolveNight(t, PERF.red, `2026-12-15#${i}`);
      expect(r.town.population).toBe(1);
    }
  });

  it('on high morale, about a quarter of mornings bring 1 to 5 named newcomers, up to the cap', () => {
    let hits = 0;
    for (let i = 0; i < 400; i++) {
      const t = town(['green', 'green', 'green', 'green', 'green', 'green'], 'high', { population: 60 });
      t.roster = t.roster!.slice(0, 60);
      const r = resolveNight(t, PERF.green, `2026-12-15#${i}`);
      const extra = r.town.population - 60 - 2; // 2 from the green night itself
      expect(extra).toBe(r.joined.length);
      if (extra > 0) {
        hits++;
        expect(extra).toBeLessThanOrEqual(5);
        expect(r.town.roster!.length).toBe(r.town.population);
        expect(r.town.roster!.slice(-extra).map((v) => v.name)).toEqual(r.joined.map((v) => v.name));
      }
    }
    expect(hits).toBeGreaterThan(70);
    expect(hits).toBeLessThan(130);

    // a full town turns them away
    for (let i = 0; i < 100; i++) {
      const t = town(['green', 'green', 'green', 'green'], 'high');
      const cap = populationCap(t);
      t.population = cap;
      addVillagers(t, cap - t.roster!.length, DAY);
      const r = resolveNight(t, PERF.green, `2026-12-15#${i}`);
      expect(r.town.population).toBe(populationCap(t));
    }
  });

  it('morale dice never change the rest of the night', () => {
    for (let i = 0; i < 50; i++) {
      const a = resolveNight(town(['red', 'red', 'red'], 'medium', { vampires: 3, vampiresRevealed: true, redWarnings: 3 }), PERF.red, `d#${i}`);
      const b = resolveNight(town(['red', 'red', 'red'], 'low', { vampires: 3, vampiresRevealed: true, redWarnings: 3 }), PERF.red, `d#${i}`);
      expect(b.taken).toEqual(a.taken);
      expect(b.town.vampires).toBe(a.town.vampires);
    }
  });
});
