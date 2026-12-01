import { describe, expect, it } from 'vitest';
import {
  applySync,
  checkinDue,
  doBuild,
  doCheckin,
  doDismissIntro,
  doPickQuest,
  doRestore,
  introDue,
  newGame,
  offerContext,
  othoHere,
  questData,
  simulateRecovery,
  tick,
} from './game';
import { easierOffer, makeOffers, questProgress } from './quests';
import { buildCost, MINE_PARTS } from './rules';
import { fallTown } from './town';
import type { GameState, SleepRecord, SpecialKind } from './types';

// 2026-11-22 is a Sunday: the quest week runs Sunday 22nd to Saturday 28th and is settled on Sunday 29th.
const SUN = '2026-11-22';
const MON = '2026-11-23';
const SAT = '2026-11-28';
const NEXT_SUN = '2026-11-29';
const ALL: SpecialKind[] = ['library', 'watchtower', 'trainingyard', 'apothecary', 'temple'];

function game(buildings: SpecialKind[] = [], gold = 2000, today = '2026-11-21'): GameState {
  let g = newGame(new Date('2026-11-21T12:00:00Z'), '2026-11-21');
  g = { ...g, town: { ...g.town, gold, population: 140 } };
  for (const k of buildings) g = doBuild(g, k, today);
  return g;
}

/** A complete town with Otho arrived and the Mine built. */
function withMine(): GameState {
  let g = game(ALL, 2000, '2026-11-20');
  g = doBuild(g, 'mine', '2026-11-21');
  return g;
}

const sleep = (id: string, end: string, recovery: number | null): SleepRecord => ({
  id,
  start: new Date(Date.parse(end) - 8 * 3600_000).toISOString(),
  end,
  tzOffset: '-05:00',
  nap: false,
  scored: true,
  performance: 90,
  recovery,
});

describe('green mornings (Apothecary)', () => {
  it('is the Apothecary quest and counts mornings with recovery 67% or more, Sunday to Saturday', () => {
    let g = game(['apothecary']);
    expect(offerContext(g, SUN).specials).toEqual(['recovery']);
    g = tick(g, SUN);
    g = doPickQuest(g, { type: 'recovery', level: 0 }, SUN);
    for (const [day, score] of [[SUN, 80], [MON, 67], ['2026-11-24', 66], ['2026-11-25', 90], [SAT, 70], [NEXT_SUN, 99]] as const) g = simulateRecovery(g, score, day);
    expect(questProgress(g.board.active!, questData(g)).value).toBe(4); // Sun, Mon, Wed, Sat; next Sunday is next week
    expect(checkinDue(g, MON)).toBeNull(); // read from WHOOP, never asked
    const gold = g.town.gold;
    g = tick(g, NEXT_SUN);
    expect(g.board.history.at(-1)!.outcome).toBe('complete');
    expect(g.town.gold - gold).toBe(25);
  });

  it('stores WHOOP recovery by the morning the sleep ended, and notices when WHOOP won’t share it', () => {
    let g = game(['apothecary']);
    g = applySync(g, { sleeps: [sleep('s1', '2026-11-24T12:00:00Z', 72)], workouts: [], recoveryOk: true }, new Date('2026-11-24T13:00:00Z'), '2026-11-24');
    expect(g.recoveries).toEqual({ '2026-11-24': 72 });
    g = applySync(g, { sleeps: [], workouts: [], recoveryOk: false }, new Date('2026-11-25T13:00:00Z'), '2026-11-25');
    expect(g.recoveryUnavailable).toBe(true);
    expect(offerContext(g, SUN).specials).toEqual([]);
  });
});

describe('questgiver pop-ups', () => {
  it('show the morning after a building is first built, once', () => {
    let g = game([], 500);
    g = doBuild(g, 'library', MON);
    expect(introDue(g, MON)).toBeNull();
    expect(introDue(g, '2026-11-24')).toBe('scholar');
    g = doDismissIntro(g, 'scholar');
    expect(introDue(g, '2026-11-25')).toBeNull();
  });

  it('do not repeat on restoring, and older saves don’t replay them for buildings already standing', () => {
    let g = game(['temple']);
    g = { ...g, intros: undefined }; // a save from before pop-ups
    const temple = g.town.buildings.find((b) => b.kind === 'temple')!;
    g = { ...g, town: { ...g.town, buildings: g.town.buildings.map((b) => (b.id === temple.id ? { ...b, status: 'disused' as const } : b)) } };
    g = doRestore(g, temple.id, MON);
    g = doBuild(g, 'library', MON);
    expect(introDue(g, '2026-11-24')).toBe('scholar');
    g = doDismissIntro(g, 'scholar');
    expect(introDue(g, '2026-11-30')).toBeNull();
  });
});

describe('Otho and the Mine', () => {
  it('Otho arrives the morning after all five buildings are in use, and only then can the Mine be built', () => {
    let g = game(ALL.slice(0, 4), 2000, MON);
    expect(g.othoFrom).toBeUndefined();
    expect(() => doBuild(g, 'mine', MON)).toThrow();
    g = doBuild(g, 'temple', MON);
    expect(g.othoFrom).toBe('2026-11-24');
    expect(othoHere(g, MON)).toBe(false);
    expect(othoHere(g, '2026-11-24')).toBe(true);
    for (const id of ['scholar', 'watch', 'guard', 'herbalist', 'priest']) g = doDismissIntro(g, id as never);
    expect(introDue(g, '2026-11-24')).toBe('otho');
    expect(buildCost('mine')).toBe(250);
    const gold = g.town.gold;
    g = doBuild(g, 'mine', '2026-11-24');
    expect(gold - g.town.gold).toBe(250);
  });

  it('a town that was already complete gets Otho on the next tick', () => {
    let g = game(ALL);
    g = { ...g, othoFrom: undefined, intros: undefined };
    g = tick(g, MON);
    expect(g.othoFrom).toBe('2026-11-24');
  });

  it('the Mine survives a fall; gold and azurite do not', () => {
    const g = withMine();
    const fallen = fallTown({ ...g.town, azurite: 5, population: 0 });
    expect(fallen.buildings.find((b) => b.kind === 'mine')!.status).toBe('active');
    expect(fallen.buildings.find((b) => b.kind === 'temple')!.status).toBe('ruin');
    expect(fallen.gold).toBe(0);
    expect(fallen.azurite).toBe(0);
  });
});

describe('mine quests', () => {
  it('are always one of three offers once the Mine stands, combining two different building quests', () => {
    for (let w = 0; w < 30; w++) {
      const offers = makeOffers(`2027-03-${String(w + 1).padStart(2, '0')}`, {}, { specials: ['reading', 'scripture'], mayor: false, mine: MINE_PARTS });
      expect(offers.map((o) => o.type).filter((t) => t === 'mine')).toHaveLength(1);
      expect(offers).toHaveLength(3);
      const mine = offers.find((o) => o.type === 'mine')!;
      expect(mine.giver).toBe('otho');
      expect(mine.parts).toHaveLength(2);
      expect(mine.parts![0]).not.toBe(mine.parts![1]);
      expect(easierOffer(offers).type).not.toBe('mine');
    }
    // After a fall with no buildings in use: two default quests and the mine quest.
    expect(makeOffers('2027-04-04', {}, { specials: [], mayor: false, mine: MINE_PARTS }).map((o) => o.type)).toContain('mine');
  });

  it('pay azurite equal to the level only when both parts are done, and unlock the next level', () => {
    let g = withMine();
    g = tick(g, SUN);
    g = doPickQuest(g, { type: 'mine', level: 0, parts: ['recovery', 'strain'] }, SUN);
    const q = g.board.active!;
    expect(q.reward).toBe(1);
    expect(q.partQuests!.map((p) => p.target)).toEqual([4, 9.5]);
    for (const d of [SUN, MON, '2026-11-24', '2026-11-25']) g = simulateRecovery(g, 80, d);
    const strong = ['2026-11-24', '2026-11-25', '2026-11-26'].map((d, i) => ({ id: `w${i}`, start: `${d}T17:00:00Z`, end: `${d}T17:40:00Z`, tzOffset: '-05:00', sport: 'run', strain: 12 }));
    g = applySync(g, { sleeps: [], workouts: strong }, new Date('2026-11-26T20:00:00Z'), '2026-11-26');
    const gold = g.town.gold;
    g = tick(g, NEXT_SUN);
    const r = g.board.history.at(-1)!;
    expect(r.outcome).toBe('complete');
    expect(r.azurite).toBe(1);
    expect(g.town.azurite).toBe(1);
    expect(g.town.gold).toBe(gold); // no gold from the mine
    expect(g.board.unlocked.mine).toBe(1);
  });

  it('pay nothing when only one part is done', () => {
    let g = withMine();
    g = tick(g, SUN);
    g = doPickQuest(g, { type: 'mine', level: 0, parts: ['recovery', 'strain'] }, SUN);
    for (const d of [SUN, MON, '2026-11-24', '2026-11-25']) g = simulateRecovery(g, 80, d);
    g = tick(g, NEXT_SUN);
    expect(g.board.history.at(-1)!.outcome).toBe('failed');
    expect(g.town.azurite ?? 0).toBe(0);
  });

  it('ask each habit part its own morning question', () => {
    let g = withMine();
    g = tick(g, SUN);
    g = doPickQuest(g, { type: 'mine', level: 0, parts: ['reading', 'scripture'] }, SUN);
    expect(checkinDue(g, MON)).toEqual({ date: SUN, type: 'reading' });
    g = doCheckin(g, SUN, true, MON, 'reading');
    expect(checkinDue(g, MON)).toEqual({ date: SUN, type: 'scripture' });
    g = doCheckin(g, SUN, false, MON, 'scripture');
    expect(checkinDue(g, MON)).toBeNull();
    const parts = g.board.active!.partQuests!;
    expect(parts[0].checkins).toEqual({ [SUN]: true });
    expect(parts[1].checkins).toEqual({ [SUN]: false });
  });
});

describe('Sunday-to-Saturday weeks', () => {
  it('moves an older save’s Monday week back to its Sunday without paying it out early', () => {
    let g = game([], 0);
    g = tick(g, MON);
    const old = { ...g.board, weekStart: MON, active: g.board.active && { ...g.board.active, weekStart: MON } };
    g = tick({ ...g, board: old }, '2026-11-24');
    expect(g.board.weekStart).toBe(SUN);
    expect(g.board.active!.weekStart).toBe(SUN);
    expect(g.board.history).toHaveLength(0);
  });
});
