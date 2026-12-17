import { describe, expect, it } from 'vitest';
import {
  applySync,
  canRecruit,
  daysUntilSettlers,
  doBuild,
  doDismissIntro,
  doDismissShip,
  doRecruit,
  introDue,
  newFacesToday,
  newGame,
  nextIntro,
  offerContext,
  shipNewsDue,
  shipAway,
  simulateNight,
  standIn,
  tick,
} from './game';
import { CODEX } from './codex';
import { makeOffers } from './quests';
import { fallTown } from './town';
import type { GameState } from './types';

const TUE = '2026-12-01';
const NEXT_TUE = '2026-12-08';

/** A town where the mayor took office on Monday 30 Nov. */
function withMayor(gold = 500, population = 120): GameState {
  const g = newGame(new Date('2026-11-21T12:00:00Z'), '2026-11-21');
  // Otho's azurite news (at 120 villagers) came long ago, so his pop-up doesn't get in the way.
  return { ...g, town: { ...g.town, gold, population }, board: { ...g.board, mayorFrom: '2026-11-30' }, prospectFrom: '2026-11-01' };
}

describe('recruiting settlers', () => {
  it('is offered only once the mayor has taken office', () => {
    const g = withMayor();
    expect(canRecruit({ ...g, board: { ...g.board, mayorFrom: undefined } }, TUE).ok).toBe(false);
    expect(canRecruit(g, '2026-11-29').ok).toBe(false);
    expect(canRecruit(g, TUE).ok).toBe(true);
  });

  it('costs 100 gold, sends the ship away for a week and counts down', () => {
    let g = doRecruit(withMayor(), TUE);
    expect(g.town.gold).toBe(400);
    expect(g.recruit).toEqual({ paidOn: TUE, arrivesOn: NEXT_TUE, count: 10 });
    expect(daysUntilSettlers(g, TUE)).toBe(7);
    expect(daysUntilSettlers(g, '2026-12-07')).toBe(1);
    expect(shipAway(g, '2026-12-07')).toBe(true);
    expect(shipAway(g, NEXT_TUE)).toBe(false);
    expect(canRecruit(g, '2026-12-03')).toMatchObject({ ok: false, reason: 'The ship is already away fetching settlers.' });
    expect(() => doRecruit(g, '2026-12-03')).toThrow();
    g = tick(g, '2026-12-07');
    expect(g.town.population).toBe(120);
  });

  it('needs the gold and room for 10 more', () => {
    expect(canRecruit(withMayor(99), TUE)).toMatchObject({ ok: false, noGold: true });
    // 3 dwellings hold 150.
    expect(canRecruit(withMayor(500, 141), TUE).ok).toBe(false);
    expect(canRecruit(withMayor(500, 140), TUE).ok).toBe(true);
  });

  it('brings the settlers on the morning a week later, with the ship cutscene', () => {
    let g = doRecruit(withMayor(), TUE);
    g = tick(g, '2026-12-10'); // opened two days late: they still arrive
    expect(g.town.population).toBe(130);
    expect(g.recruit).toBeNull();
    expect(g.pending.events.some((e) => e.rule === 'recruit')).toBe(true);
    const news = shipNewsDue(g);
    expect(news).toMatchObject({ kind: 'recruit', date: '2026-12-10', heading: 'New settlers have arrived', gain: '+10 villagers', newFaces: true });
    expect(news?.lines[0]).toContain('10 new settlers');
    expect(newFacesToday(g, '2026-12-10')).toBe(true);
    expect(newFacesToday(g, '2026-12-11')).toBe(false);
    g = doDismissShip(g);
    expect(shipNewsDue(g)).toBeNull();
    // The captain's arrival is in the cutscene now, not a questgiver pop-up.
    expect(introDue(doDismissIntro(g, 'mayor'), '2026-12-10')).toBeNull();
    // A second voyage gets its own cutscene.
    g = doRecruit(g, '2026-12-10');
    g = tick(g, '2026-12-17');
    expect(g.town.population).toBe(140);
    expect(shipNewsDue(g)?.date).toBe('2026-12-17');
  });

  it('only lands as many as the dwellings hold; the rest stay aboard', () => {
    let g = doRecruit(withMayor(500, 140), TUE);
    g = { ...g, town: { ...g.town, population: 146 } };
    g = tick(g, NEXT_TUE);
    expect(g.town.population).toBe(150);
    expect(shipNewsDue(g)?.lines.join(' ')).toContain('6 more had to stay aboard');
  });

  it('still arrives after a fall', () => {
    let g = doRecruit(withMayor(), TUE);
    g = { ...g, town: fallTown(g.town) };
    g = tick(g, NEXT_TUE);
    expect(g.town.population).toBe(110);
  });
});

describe('while the ship is away', () => {
  it('the mayor stands in for the captain', () => {
    const g = doRecruit(withMayor(), TUE);
    expect(standIn(g, '2026-12-03', 'captain')).toBe('mayor');
    expect(standIn(g, '2026-12-03', 'scholar')).toBe('scholar');
    expect(standIn(g, NEXT_TUE, 'captain')).toBe('captain');
  });

  it('gives the morning report from the mayor', () => {
    let g = doRecruit(withMayor(), TUE);
    g = simulateNight(g, 90, new Date('2026-12-03T12:00:00Z'), '2026-12-03');
    expect(g.recaps.at(-1)!.speaker).toBe('mayor');
    g = applySync(g, { sleeps: [], workouts: [] }, new Date('2026-12-08T12:00:00Z'), NEXT_TUE);
    g = simulateNight(g, 90, new Date('2026-12-08T12:00:00Z'), NEXT_TUE);
    expect(g.recaps.at(-1)!.speaker).toBe('captain');
  });

  it('has the mayor post every default quest', () => {
    const g = doRecruit(withMayor(), TUE);
    const ctx = offerContext(g, '2026-12-06');
    expect(ctx.captainAway).toBe(true);
    for (let i = 0; i < 10; i++) expect(makeOffers('2026-12-06', {}, ctx, `s${i}`).every((o) => o.giver === 'mayor')).toBe(true);
  });
});

describe('the mayor’s pop-up', () => {
  it('shows once on the day she takes office and mentions recruiting', async () => {
    const { INTROS } = await import('./intros');
    expect(INTROS.mayor!.lines.join(' ')).toMatch(/recruit/);
    let g = withMayor();
    g = tick(g, TUE); // a save from before her pop-up
    expect(introDue(g, TUE)).toBe('mayor');
    g = doDismissIntro(g, 'mayor');
    g = tick(g, '2026-12-02');
    expect(introDue(g, '2026-12-02')).toBeNull();
  });
});

describe('townsfolk codex pages', () => {
  it('has one page for each questgiver but the captain', () => {
    const folk = CODEX.filter((p) => p.kind === 'townsfolk').map((p) => p.giver);
    expect(folk.sort()).toEqual(['guard', 'herbalist', 'mayor', 'otho', 'priest', 'scholar', 'watch', 'witch']);
  });

  it('unlocks a giver’s page when their building is built, and keeps it if it falls into disuse', () => {
    let g = newGame(new Date('2026-11-21T12:00:00Z'), '2026-11-21');
    g = { ...g, town: { ...g.town, gold: 1000, population: 150 } };
    expect(g.codex).not.toContain('folk-priest');
    g = doBuild(g, 'temple', '2026-11-21');
    expect(g.codex).toContain('folk-priest');
    expect(g.codex).not.toContain('folk-scholar');
  });

  it('unlocks pages for buildings and the mayor already in older saves', () => {
    let g = withMayor(1000);
    g = doBuild(g, 'watchtower');
    expect(g.codex).not.toContain('folk-watch');
    g = tick(g, TUE);
    expect(g.codex).toEqual(expect.arrayContaining(['folk-watch', 'folk-mayor']));
  });

  it('unlocks the mayor’s page when she takes office, not before', () => {
    let g = withMayor();
    g = tick(g, '2026-11-29');
    expect(g.codex).not.toContain('folk-mayor');
    g = tick(g, '2026-11-30');
    expect(g.codex).toContain('folk-mayor');
  });
});
