/** Where the graves go in the Town Hall's graveyard: a box that never changes size, tiled with dirt plots that shrink to fit every stone. */

export interface GraveLayout {
  cols: number;
  rows: number;
  /** Width and height of one plot of the ground tile, in px. One stone stands on each plot. */
  cellW: number;
  cellH: number;
}

/**
 * The ground is vc_tile_graveyard: a repeating tile of 4 x 4 dirt plots. These say where a plot's middle falls,
 * as fractions of the plot pitch, so the stones line up with the art at any size.
 */
export const GROUND = {
  /** plots across (and down) one tile */
  plotsPerTile: 4,
  plotX: 213 / 256,
  plotY: 210 / 256,
};
/** A stone is this tall, as a share of the plot pitch. */
export const STONE_H = 0.69;
/** A stone's base sits this far down its cell: at the head of the grave, just above the plot's middle. */
export const STONE_BASE = 0.48;
/** Room the top row of stones needs above the grid, since a stone stands taller than the top half of its plot. */
export const HEADROOM = STONE_H - STONE_BASE;
/** The biggest a plot gets, so the first few graves look like graves and not monuments. */
export const MAX_CELL_W = 72;

/**
 * The grid of plots that fits `n` stones in a `w` x `h` box with the plots as big as they can be.
 * Tries every column count and keeps the one whose plots come out widest.
 */
export function graveLayout(n: number, w: number, h: number): GraveLayout {
  if (n <= 0 || w <= 0 || h <= 0) return { cols: 0, rows: 0, cellW: 0, cellH: 0 };
  let best = { cols: 1, rows: n, cellW: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cellW = Math.min(w / cols, h / (rows + HEADROOM), MAX_CELL_W);
    // at the size cap many column counts tie: prefer fewer rows, so early graves stand in a line
    if (cellW >= best.cellW - 0.01) best = { cols, rows, cellW };
  }
  return { cols: best.cols, rows: best.rows, cellW: best.cellW, cellH: best.cellW };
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
