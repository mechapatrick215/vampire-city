/** Where the graves go in the Town Hall's graveyard: a box that never changes size and a grid of stones that shrinks to fit them all. */

export interface GraveLayout {
  cols: number;
  rows: number;
  /** Width and height of one cell, in px. A stone is drawn a little smaller than its cell. */
  cellW: number;
  cellH: number;
}

/** A stone is taller than it is wide: width / height. */
export const STONE_ASPECT = 0.75;
/** The biggest a stone gets, so the first few graves look like graves and not monuments. */
export const MAX_CELL_W = 40;

/**
 * The grid that fits `n` stones in a `w` x `h` box with the stones as big as they can be.
 * Tries every column count and keeps the one whose cells come out widest.
 */
export function graveLayout(n: number, w: number, h: number): GraveLayout {
  if (n <= 0 || w <= 0 || h <= 0) return { cols: 0, rows: 0, cellW: 0, cellH: 0 };
  let best = { cols: 1, rows: n, cellW: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cellW = Math.min(w / cols, (h / rows) * STONE_ASPECT, MAX_CELL_W);
    // at the size cap many column counts tie: prefer fewer rows, so early graves stand in a line
    if (cellW >= best.cellW - 0.01) best = { cols, rows, cellW };
  }
  const cellW = best.cellW;
  return { cols: best.cols, rows: best.rows, cellW, cellH: cellW / STONE_ASPECT };
}

/** Which of the `n` tombstone pictures the i-th grave gets: random-looking, but the same stone every time. */
export function stoneFor(i: number, n: number): number {
  if (n <= 0) return 0;
  return Math.min(n - 1, Math.floor(((wobble(i, 3) + 1) / 2) * n));
}

/** A small, steady wobble for the i-th stone (-1..1), so rows don't look ruled. */
export function wobble(i: number, salt = 0): number {
  const x = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}
