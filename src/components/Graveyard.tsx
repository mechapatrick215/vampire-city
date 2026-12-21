import { useLayoutEffect, useRef, useState } from 'react';
import manifest from '../art-manifest.json';
import { art } from '../art';
import { GROUND, HEADROOM, MAX_CELL_W, STONE_BASE, STONE_H, graveLayout, stoneFor, wobble } from '../engine/graveyard';
import { shortDate } from '../engine/roster';
import type { LostVillager } from '../engine/types';
import './graveyard.css';

/** Real tombstone sprites, once drawn, are `vc_prop_tombstone_0`, `_1` ... (see the Midjourney prompt). */
const STONE_ART = manifest.files.filter((f) => /^vc_prop_tombstone_\d+$/.test(f)).sort();

/**
 * Stand-in tombstones until the art exists: two pixel stones on a 10 x 14 grid.
 * A round-topped slab with an epitaph scratch, and a stone cross.
 */
const SLAB =
  'M2 2h1V1h4v1h1v1h1v10H1V3h1z';
const CROSS =
  'M4 0h2v3h3v2H6v8H4V5H1V3h3z';
function StandInStone({ kind, fresh }: { kind: number; fresh: boolean }) {
  return (
    <svg viewBox="0 0 10 14" shapeRendering="crispEdges" aria-hidden="true">
      {kind === 1 ? (
        <>
          <path d={CROSS} fill="#6f7480" />
          <path d="M4 0h1v13H4zM1 3h3v1H1z" fill="#8c919c" />
        </>
      ) : (
        <>
          <path d={SLAB} fill="#727885" />
          <path d="M2 3h1V2h1v11H2z" fill="#8e94a0" />
          <path d="M8 3h1v10H8z" fill="#5a5f6a" />
          <path d="M4 5h3v1H4zM4 7h2v1H4z" fill="#4d525c" />
        </>
      )}
      <path d={fresh ? 'M0 13h10v1H0zM1 12h8v1H1z' : 'M0 13h10v1H0z'} fill={fresh ? '#5b3f2a' : '#2f4a2c'} />
    </svg>
  );
}

/**
 * The Town Hall's record of the lost, drawn as a graveyard: one stone per villager the vampires took,
 * oldest first, one per dirt plot. The box never changes size; the plots and stones shrink to fit as it fills. Tap a stone to read it.
 */
export function Graveyard({ lost }: { lost: LostVillager[] }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [open, setOpen] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = lost.length;
  const pad = 6;
  const g = graveLayout(n, size.w - pad * 2, size.h - pad * 2);
  const lastDied = n ? lost.reduce((m, d) => (d.died > m ? d.died : m), lost[0].died) : '';
  const picked = open !== null ? lost[open] : null;
  // a grid narrower than the box sits in the middle of it; the top row's stones need a little room above
  const pitch = g.cols ? g.cellW : MAX_CELL_W;
  const offX = (size.w - g.cols * pitch) / 2;
  const offY = (size.h - (g.rows + HEADROOM) * pitch) / 2 + HEADROOM * pitch;
  // the ground tile is scaled and slid so its dirt plots fall exactly under the grid's cells
  const ground = {
    backgroundImage: `url(${art('vc_tile_graveyard')})`,
    backgroundSize: `${GROUND.plotsPerTile * pitch}px`,
    backgroundPosition: `${offX + (0.5 - GROUND.plotX) * pitch}px ${offY + (0.5 - GROUND.plotY) * pitch}px`,
  };

  return (
    <div className="lost">
      <div className="lost-head">
        <b>The lost</b>
        <span className="muted">{n ? `${n} taken by the vampires` : 'Nobody yet. Keep it that way.'}</span>
      </div>
      <div ref={boxRef} className="graveyard" onClick={() => setOpen(null)}>
        {size.w > 0 && <div className="ground" style={ground} aria-hidden="true" />}
        {g.cols > 0 &&
          lost.map((d, i) => {
            const col = i % g.cols;
            const row = Math.floor(i / g.cols);
            const fresh = d.died === lastDied;
            const kind = Math.abs(Math.round(wobble(i, 2) * 10)) % 4 === 0 ? 1 : 0;
            return (
              <button
                key={i}
                className={`stone${open === i ? ' open' : ''}${fresh ? ' fresh' : ''}`}
                style={{
                  // one stone per plot, standing at the head of the grave
                  left: offX + col * pitch + pitch * 0.1,
                  top: offY + row * pitch + pitch * (STONE_BASE - STONE_H),
                  width: pitch * 0.8,
                  height: pitch * STONE_H,
                  zIndex: row + 1,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(open === i ? null : i);
                }}
                aria-label={`${d.name}, died ${shortDate(d.died)}`}
                aria-pressed={open === i}
              >
                {STONE_ART.length ? (
                  <img src={art(STONE_ART[stoneFor(i, STONE_ART.length)])} alt="" draggable={false} />
                ) : (
                  <StandInStone kind={kind} fresh={fresh} />
                )}
              </button>
            );
          })}
      </div>
      <div className="epitaph" aria-live="polite">
        {picked ? (
          <>
            <b>{picked.name}</b>
            <span className="line">
              <span className="dates">
                {shortDate(picked.arrived)} – <span className="died">{shortDate(picked.died)}</span>
              </span>
              <span className="muted">{picked.job}</span>
            </span>
          </>
        ) : (
          <span className="muted">{n ? 'Tap a stone to read it.' : 'The graveyard is empty.'}</span>
        )}
      </div>
    </div>
  );
}
