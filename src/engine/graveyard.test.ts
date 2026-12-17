import { describe, expect, it } from 'vitest';
import { HEADROOM, MAX_CELL_W, graveLayout } from './graveyard';

describe('graveLayout', () => {
  it('has room for every stone and stays inside the box', () => {
    for (const n of [1, 2, 5, 13, 40, 120, 500]) {
      const g = graveLayout(n, 250, 150);
      expect(g.cols * g.rows).toBeGreaterThanOrEqual(n);
      expect(g.cols * g.cellW).toBeLessThanOrEqual(250 + 1e-6);
      expect((g.rows + HEADROOM) * g.cellH).toBeLessThanOrEqual(150 + 1e-6);
    }
  });

  it('caps the size of the first few stones', () => {
    expect(graveLayout(1, 250, 150).cellW).toBe(MAX_CELL_W);
  });

  it('shrinks the stones as the graveyard fills', () => {
    let last = Infinity;
    for (let n = 1; n <= 300; n++) {
      const w = graveLayout(n, 250, 150).cellW;
      expect(w).toBeLessThanOrEqual(last + 1e-9);
      last = w;
    }
    expect(last).toBeLessThan(15);
  });

  it('is empty with nobody to bury', () => {
    expect(graveLayout(0, 250, 150).cols).toBe(0);
  });
});
