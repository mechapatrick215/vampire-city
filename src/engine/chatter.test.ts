import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { COLORS, NEWS, newsFor, parseComments, pickComment, SPEAKERS } from './chatter';
import { doBuild, doRestore, newGame, simulateNight } from './game';
import { makeRng } from './rng';

const text = readFileSync(new URL('../content/villager-comments.md', import.meta.url), 'utf8');
const book = parseComments(text);
const all = [...Object.values(book.mood).flat(), ...book.sunday, ...Object.values(book.news).flat()];

describe('villager comments file', () => {
  it('has 10 lines for every colour and speaker, plus Sunday and building news', () => {
    for (const c of COLORS) for (const s of SPEAKERS) expect(book.mood[`${c}:${s}`], `${c}: ${s}`).toHaveLength(10);
    expect(book.sunday).toHaveLength(10);
    for (const n of NEWS) expect(book.news[n], n).toHaveLength(10);
  });

  it('uses no real numbers and only known blanks', () => {
    for (const l of all) {
      expect(l, l).not.toMatch(/\d/);
      for (const b of l.match(/\{[^}]*\}/g) ?? []) expect(['{weekday}', '{building}'], l).toContain(b);
    }
    for (const l of [...Object.values(book.mood).flat(), ...book.sunday]) expect(l, l).not.toContain('{building}');
    for (const l of Object.values(book.news).flat()) expect(l, l).toContain('{building}');
  });
});

describe('picking a comment', () => {
  const tuesday = '2026-12-01';
  const sunday = '2026-11-29';

  it('speaks in the speaker’s own voice for last night’s colour', () => {
    const rng = makeRng('a');
    for (let i = 0; i < 30; i++) {
      const c = pickComment(book, 'watchman', { color: 'red', today: tuesday, news: [], count: i }, rng)!;
      expect(c.kind).toBe('mood');
      expect(book.mood['red:watchman'].map((l) => l.replace('{weekday}', 'Tuesday'))).toContain(c.text);
    }
  });

  it('fills in the weekday', () => {
    const rng = makeRng('b');
    const said = Array.from({ length: 200 }, (_, i) => pickComment(book, 'villager', { color: 'green', today: tuesday, news: [], count: i }, rng)!.text);
    expect(said.some((t) => t.includes('Tuesday'))).toBe(true);
    expect(said.some((t) => t.includes('{'))).toBe(false);
  });

  it('opens with building news, then mixes it in', () => {
    const rng = makeRng('c');
    const news = [{ kind: 'temple' as const, change: 'built' as const, showOn: tuesday }];
    const first = pickComment(book, 'fighter', { color: 'amber', today: tuesday, news, count: 0 }, rng)!;
    expect(first.kind).toBe('built');
    expect(first.text).toContain('Temple');
    const kinds = Array.from({ length: 300 }, (_, i) => pickComment(book, 'fighter', { color: 'amber', today: tuesday, news, count: i + 1 }, rng)!.kind);
    expect(kinds.filter((k) => k === 'built').length).toBeGreaterThan(50);
    expect(kinds.filter((k) => k === 'mood').length).toBeGreaterThan(100);
  });

  it('makes every other comment a rest-day line on Sundays, and none on other days', () => {
    const rng = makeRng('d');
    const kinds = (day: string) => Array.from({ length: 300 }, (_, i) => pickComment(book, 'priest', { color: 'green', today: day, news: [], count: i }, rng)!.kind);
    expect(kinds(sunday)).toEqual(Array.from({ length: 300 }, (_, i) => (i % 2 === 0 ? 'sunday' : 'mood')));
    expect(kinds(tuesday)).not.toContain('sunday');
  });

  it('avoids repeating recent lines', () => {
    const rng = makeRng('e');
    const recent: string[] = [];
    for (let i = 0; i < 10; i++) {
      const c = pickComment(book, 'scholar', { color: 'amber', today: tuesday, news: [], count: i }, rng, recent)!;
      expect(recent).not.toContain(c.text);
      recent.push(c.text);
    }
  });
});

describe('building news', () => {
  it('is talked about the day after building or restoring', () => {
    let g = newGame(new Date('2026-12-01T09:00:00Z'), '2026-12-01');
    g.town.gold = 1000;
    g = doBuild(g, 'watchtower', '2026-12-01');
    expect(newsFor(g, '2026-12-01')).toEqual([]);
    expect(newsFor(g, '2026-12-02')).toEqual([{ kind: 'watchtower', change: 'built', showOn: '2026-12-02' }]);
    g.town.buildings.find((b) => b.kind === 'watchtower')!.status = 'disused';
    g = doRestore(g, g.town.buildings.find((b) => b.kind === 'watchtower')!.id, '2026-12-03');
    expect(newsFor(g, '2026-12-04')[0].change).toBe('restored');
  });

  it('records buildings that fell into disuse overnight', () => {
    let g = newGame(new Date('2026-12-01T09:00:00Z'), '2026-12-01');
    g.town.gold = 1000;
    g.town.population = 150;
    for (const k of ['watchtower', 'temple', 'library', 'apothecary', 'trainingyard'] as const) g = doBuild(g, k, '2026-11-01');
    g.town.population = 20;
    const now = new Date('2026-12-01T09:00:00');
    for (let i = 0; i < 20 && !(g.news ?? []).some((n) => n.change === 'disused'); i++) g = simulateNight(g, 75, now, '2026-12-01');
    const d = (g.news ?? []).find((n) => n.change === 'disused')!;
    expect(d).toBeTruthy();
    expect(d.showOn).toBe('2026-12-01');
  });
});
