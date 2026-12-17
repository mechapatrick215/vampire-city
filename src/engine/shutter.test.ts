import { describe, expect, it } from 'vitest';
import { parseComments, pickComment } from './chatter';
import {
  azuriteKnown,
  canHireWitches,
  canRecruit,
  canSellAzurite,
  daysUntilShip,
  doDismissShip,
  doPickQuest,
  doRecruit,
  doRestore,
  doSellAzurite,
  doShutter,
  newGame,
  recruitCost,
  shipAway,
  shipErrand,
  shipNewsDue,
  shutterCancelsQuest,
  tick,
} from './game';
import { stoneFor } from './graveyard';
import { makeRng } from './rng';
import { RULES } from './rules';
import { canBuild, canRestore, fallTown, standingSpecials } from './town';
import { crowdRoles } from './villagers';
import type { Building, GameState, Town } from './types';

const DAY = '2026-12-01'; // a Tuesday
const WEEK = '2026-12-08';

function game(town: Partial<Town> = {}, extra: Partial<GameState> = {}): GameState {
  const g = newGame(new Date('2026-11-21T12:00:00Z'), '2026-11-21');
  return { ...g, town: { ...g.town, roster: undefined, ...town }, ...extra };
}

const bldg = (id: string, kind: Building['kind'], status: Building['status'] = 'active', slot = 10): Building => ({ id, kind, status, slot });

describe('shuttering buildings', () => {
  it('closes a special building; it stops counting toward the building limit', () => {
    const g = game({ population: 70, gold: 500, buildings: [...game().town.buildings, bldg('t', 'temple'), bldg('l', 'library', 'active', 11)] });
    expect(standingSpecials(g.town)).toBe(2);
    const s = doShutter(g, 't', DAY);
    expect(s.town.buildings.find((b) => b.id === 't')!.status).toBe('disused');
    expect(standingSpecials(s.town)).toBe(1);
    // With the Temple shuttered, 70 villagers have room for a second special building in use.
    expect(canBuild(s.town, 'watchtower').ok).toBe(true);
    expect(s.news?.some((n) => n.kind === 'temple' && n.change === 'disused' && n.showOn === DAY)).toBe(true);
  });

  it('refuses buildings that can’t be shuttered', () => {
    const g = game({ buildings: [...game().town.buildings, bldg('m', 'mine')] });
    expect(() => doShutter(g, 'm', DAY)).toThrow();
    expect(() => doShutter(g, 'start-1', DAY)).toThrow(); // Town Hall
    expect(() => doShutter(g, 'start-3', DAY)).toThrow(); // a dwelling
  });

  it('cancels a quest from that building with no reward, and the player can pick another today', () => {
    let g = game({ population: 200, buildings: [...game().town.buildings, bldg('l', 'library')] });
    g = { ...g, board: { ...g.board, weekStart: '2026-11-29', offers: [{ type: 'reading', level: 0, giver: 'scholar' }, { type: 'minutes', level: 0 }] } };
    g = doPickQuest(g, { type: 'reading', level: 0, giver: 'scholar' }, DAY);
    expect(shutterCancelsQuest(g, 'library')).toBe(true);
    const s = doShutter(g, 'l', DAY);
    expect(s.board.active).toBeNull();
    expect(s.board.history.at(-1)).toMatchObject({ type: 'reading', outcome: 'abandoned', paid: 0 });
    expect(s.board.offers.map((o) => o.type)).toEqual(['minutes']);
    const picked = doPickQuest(s, { type: 'minutes', level: 0 }, DAY);
    expect(picked.board.active?.type).toBe('minutes');
    // Nothing auto-starts in the meantime.
    expect(tick(s, '2026-12-02').board.active).toBeNull();
  });

  it('gates reopening a disused special by the building limit, but never a ruin', () => {
    const base = game().town.buildings;
    const t: Town = { ...game().town, population: 60, gold: 500, buildings: [...base, bldg('a', 'temple'), bldg('b', 'library', 'active', 11), bldg('c', 'watchtower', 'disused', 12), bldg('d', 'apothecary', 'ruin', 13)] };
    // 2 in use already: a third needs 90 villagers.
    expect(canRestore(t, 'c')).toMatchObject({ ok: false });
    expect(canRestore(t, 'c').reason).toContain('90 villagers');
    expect(canRestore({ ...t, population: 90 }, 'c').ok).toBe(true);
    expect(canRestore(t, 'd').ok).toBe(true);
    expect(canRestore({ ...t, gold: 10 }, 'd')).toMatchObject({ ok: false, noGold: true });
  });

  it('Coven: witches leave, can’t be hired, recruiting back to 100; reopening restores it all', () => {
    let g = game(
      { population: 120, gold: 500, vampires: 2, vampiresRevealed: true, buildings: [...game().town.buildings, bldg('cv', 'coven')] },
      { board: { ...game().board, mayorFrom: '2026-11-01' }, prospectFrom: '2026-11-01' },
    );
    expect(recruitCost(g)).toBe(RULES.recruitCostWithCoven);
    expect(crowdRoles(g.town, 20)).toContain('coven');
    g = doShutter(g, 'cv', DAY);
    expect(recruitCost(g)).toBe(RULES.recruitCost);
    expect(canHireWitches(g, 'gold')).toMatchObject({ ok: false });
    expect(crowdRoles(g.town, 20)).not.toContain('coven');
    // Not counted toward the limit: reopening needs no room, just the 40 gold.
    expect(canRestore({ ...g.town, population: 10 }, 'cv').ok).toBe(true);
    g = doRestore(g, 'cv', DAY);
    expect(recruitCost(g)).toBe(RULES.recruitCostWithCoven);
    expect(canHireWitches(g, 'gold').ok).toBe(true);
  });

  it('stays shuttered through a fall', () => {
    const t = fallTown({ ...game().town, buildings: [...game().town.buildings, bldg('cv', 'coven', 'disused'), bldg('o', 'outpost')] });
    expect(t.buildings.find((b) => b.id === 'cv')!.status).toBe('disused');
    expect(t.buildings.find((b) => b.id === 'o')!.status).toBe('active');
  });

  it('Outpost: no prospecting while shuttered, and reopening doesn’t roll the empty days', () => {
    let g = game({ gold: 100, buildings: [...game().town.buildings, bldg('o', 'outpost', 'disused')] }, { prospectFrom: '2026-11-01', prospectedThrough: '2026-11-01' });
    g = tick(g, DAY);
    expect(g.town.azurite ?? 0).toBe(0);
    expect(g.prospectedThrough).toBe(DAY);
    g = doRestore(g, 'o', '2026-12-20');
    expect(g.prospectedThrough).toBe('2026-12-20');
  });
});

describe('selling azurite', () => {
  const withAzurite = (azurite: number, extra: Partial<GameState> = {}) =>
    tick(game({ azurite, population: 120, gold: 500 }, { board: { ...game().board, mayorFrom: '2026-11-01' }, prospectFrom: '2026-11-01', ...extra }), DAY);

  it('is offered only once the town has had azurite, and stays offered', () => {
    expect(azuriteKnown(withAzurite(0))).toBe(false);
    const g = withAzurite(3);
    expect(azuriteKnown(g)).toBe(true);
    const sold = doSellAzurite(g, 3, DAY);
    expect(sold.town.azurite).toBe(0);
    expect(azuriteKnown(tick(sold, '2026-12-02'))).toBe(true);
  });

  it('sends the chosen amount away for a week and brings back 200 gold each, with the ship cutscene', () => {
    let g = withAzurite(5);
    expect(canSellAzurite(g, 6).ok).toBe(false);
    expect(canSellAzurite(g, 0).ok).toBe(false);
    g = doSellAzurite(g, 2, DAY);
    expect(g.town.azurite).toBe(3);
    expect(g.sale).toEqual({ paidOn: DAY, arrivesOn: WEEK, azurite: 2, gold: 400 });
    expect(shipAway(g, '2026-12-07')).toBe(true);
    expect(shipErrand(g)).toBe('sale');
    expect(daysUntilShip(g, DAY)).toBe(7);
    g = tick(g, '2026-12-07');
    expect(g.town.gold).toBe(500);
    g = tick(g, WEEK);
    expect(g.town.gold).toBe(900);
    expect(g.sale).toBeNull();
    expect(shipNewsDue(g)).toMatchObject({ kind: 'sale', azurite: 2, gold: 400, date: WEEK });
    expect(shipNewsDue(doDismissShip(g))).toBeNull();
  });

  it('shares the ship with recruiting: one voyage at a time', () => {
    const g = withAzurite(2);
    const selling = doSellAzurite(g, 1, DAY);
    expect(canRecruit(selling, DAY)).toMatchObject({ ok: false });
    expect(canRecruit(selling, DAY).reason).toContain('selling azurite');
    const recruiting = doRecruit(g, DAY);
    expect(canSellAzurite(recruiting, 1)).toMatchObject({ ok: false });
    expect(canSellAzurite(recruiting, 1).reason).toContain('fetching settlers');
  });

  it('still pays after a fall', () => {
    let g = doSellAzurite(withAzurite(2), 2, DAY);
    g = { ...g, town: fallTown(g.town) };
    g = tick(g, WEEK);
    expect(g.town.gold).toBe(400);
  });
});

describe('villager talk about the recruiting voyage', () => {
  const book = parseComments(`## amber: villager\n- mood\n## newcomers\n- coming soon\n## arrivals\n- new faces\n## built\n- news`);
  const ctx = { color: 'amber' as const, today: DAY, news: [], count: 0 };

  it('welcomes new faces first on the day settlers land, ahead of building news', () => {
    const news = [{ kind: 'temple' as const, change: 'built' as const, showOn: DAY }];
    expect(pickComment(book, 'villager', { ...ctx, news, arrivals: true }, makeRng('a'))?.kind).toBe('arrivals');
    expect(pickComment(book, 'villager', { ...ctx, news, arrivals: true, count: 1 }, () => 0.99)?.kind).not.toBe('arrivals');
  });

  it('looks forward to the settlers about 1 comment in 4 while the ship is away', () => {
    const rng = makeRng('n');
    let n = 0;
    for (let i = 1; i <= 400; i++) if (pickComment(book, 'villager', { ...ctx, count: i, newcomers: true }, rng)?.kind === 'newcomers') n++;
    expect(n).toBeGreaterThan(70);
    expect(n).toBeLessThan(130);
  });
});

describe('tombstones', () => {
  it('picks a steady, mixed-up stone for each grave', () => {
    const picks = Array.from({ length: 24 }, (_, i) => stoneFor(i, 6));
    expect(picks.every((p) => p >= 0 && p < 6)).toBe(true);
    expect(new Set(picks).size).toBeGreaterThanOrEqual(5);
    expect(picks).not.toEqual(Array.from({ length: 24 }, (_, i) => i % 6));
    expect(stoneFor(7, 6)).toBe(picks[7]);
  });
});
