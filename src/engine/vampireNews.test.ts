import { describe, expect, it } from 'vitest';
import { cutscenesToday, doDismissVampires, doReplayCutscenes, newGame, simulateNight, tick, vampireNewsDue } from './game';
import { addDays } from './time';
import type { Color, GameState } from './types';

const now = new Date('2026-12-15T12:00:00Z');
const DAY = '2026-12-15';
const PERF: Record<Color, number> = { green: 90, amber: 75, red: 50 };

function night(g: GameState, c: Color): GameState {
  return simulateNight(g, PERF[c], now, DAY);
}

/** Red nights until the vampires come. */
function untilVampires(g: GameState): GameState {
  for (let i = 0; i < 10 && g.town.vampires === 0; i++) g = night(g, 'red');
  expect(g.town.vampires).toBeGreaterThan(0);
  return g;
}

/** Green nights until the last vampire is driven out. */
function untilFree(g: GameState): GameState {
  for (let i = 0; i < 20 && g.town.vampires > 0; i++) g = night(g, 'green');
  expect(g.town.vampires).toBe(0);
  return g;
}

describe('vampire cutscenes', () => {
  it('warnings show nothing; the first vampire queues the appear cutscene once', () => {
    let g = night(newGame(now, DAY), 'red');
    expect(vampireNewsDue(g)).toBeNull();
    g = untilVampires(g);
    expect(vampireNewsDue(g)).toMatchObject({ kind: 'appear' });
    g = doDismissVampires(g);
    expect(vampireNewsDue(g)).toBeNull();
    // more vampires arriving is not news
    g = night(g, 'red');
    expect(vampireNewsDue(g)).toBeNull();
  });

  it('the last vampire driven out queues the gone cutscene, and their return queues appear again', () => {
    let g = doDismissVampires(untilVampires(newGame(now, DAY)));
    g = untilFree(g);
    expect(vampireNewsDue(g)).toMatchObject({ kind: 'gone' });
    g = doDismissVampires(g);
    g = night(g, 'red');
    expect(g.town.vampires).toBe(1);
    expect(vampireNewsDue(g)).toMatchObject({ kind: 'appear' });
  });

  it('coming and going before the app is opened cancel out', () => {
    let g = untilFree(untilVampires(newGame(now, DAY)));
    expect(vampireNewsDue(g)).toBeNull();
  });

  it('witches destroying the last vampire queue the gone cutscene', () => {
    let g = doDismissVampires(untilVampires(newGame(now, DAY)));
    g = { ...g, town: { ...g.town, vampires: 1 } };
    // find a hire day whose hunt succeeds
    for (let i = 0; i < 50; i++) {
      const paidOn = addDays(DAY, i);
      const h = tick({ ...g, witches: { paidOn, returnsOn: DAY, paidWith: 'azurite' } }, DAY);
      if (h.town.vampires === 0) {
        expect(vampireNewsDue(h)).toMatchObject({ kind: 'gone', date: DAY });
        return;
      }
    }
    throw new Error('no successful hunt found');
  });
});

describe('watching today’s cutscene again', () => {
  it('offers today’s cutscenes again, in order, but not older ones', () => {
    let g = untilVampires(newGame(now, DAY));
    const date = vampireNewsDue(g)!.date;
    g = doDismissVampires(g);
    expect(cutscenesToday(g, date)).toContain('vampires');
    expect(cutscenesToday(g, addDays(date, 1))).toEqual([]);
    g = doReplayCutscenes(g, date);
    expect(vampireNewsDue(g)).toMatchObject({ kind: 'appear' });
    expect(doReplayCutscenes(g, addDays(date, 1))).toBe(g);
  });
});
