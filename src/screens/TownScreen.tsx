import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Ctx } from '../App';
import { art, buildingArt, roleSprite, villagerSprite } from '../art';
import GiverIntro from '../components/GiverIntro';
import VillageChip from '../components/VillageChip';
import VillagerChatter from '../components/VillagerChatter';
import { newsFor } from '../engine/chatter';
import { daysUntilSettlers, shipAway } from '../engine/game';
import { BUILDING_INFO } from '../engine/rules';
import { makeRng } from '../engine/rng';
import type { Building, SpecialKind } from '../engine/types';
import { LostRecord, Roster } from '../components/Roster';
import { rosterRoles, speakerName } from '../engine/roster';
import { crowdRoles, crowdSize, ROLES } from '../engine/villagers';

/**
 * Where buildings stand on the day map, as % of the map (x = centre, y = bottom edge).
 * Slots 0-5 are the starting buildings; new buildings take the next free slot.
 */
const SLOTS: { x: number; y: number; w: number }[] = [
  { x: 20, y: 71, w: 26 }, // 0 dock, on the pier
  { x: 45, y: 36, w: 27 }, // 1 town hall, upper clearing
  { x: 84, y: 22, w: 30 }, // 2 forest edge
  { x: 27, y: 50, w: 21 }, // 3 dwelling
  { x: 69, y: 34, w: 20 }, // 4 dwelling
  { x: 72, y: 54, w: 21 }, // 5 dwelling
  { x: 49, y: 56, w: 22 },
  { x: 27, y: 30, w: 20 },
  { x: 86, y: 45, w: 20 },
  { x: 12, y: 42, w: 19 },
  { x: 58, y: 70, w: 21 },
  { x: 44, y: 84, w: 20 },
  { x: 40, y: 18, w: 19 },
  { x: 62, y: 21, w: 19 },
  { x: 11, y: 57, w: 18 },
  { x: 56, y: 95, w: 20 },
  { x: 83, y: 67, w: 20 },
  { x: 35, y: 67, w: 20 },
  { x: 22, y: 19, w: 18 },
  { x: 73, y: 83, w: 20 },
];

/** Tall or narrow pictures are drawn a little smaller so they don't tower over the town. */
const KIND_SCALE: Partial<Record<Building['kind'], number>> = { watchtower: 0.6, library: 0.75, temple: 0.95, apothecary: 0.9, trainingyard: 1.1, mine: 1.05, coven: 0.9, outpost: 0.8 };

function slotPos(slot: number) {
  if (slot < SLOTS.length) return SLOTS[slot];
  // Beyond the planned spots: spread along the path, slightly smaller.
  const rng = makeRng(`slot${slot}`);
  return { x: 15 + rng() * 70, y: 20 + rng() * 70, w: 17 };
}

/** Open ground the villagers stroll between. */
const WALK = [
  [40, 42], [55, 40], [45, 47], [60, 47], [38, 56], [52, 58], [28, 62], [44, 66], [62, 44], [35, 33], [48, 30], [30, 72], [40, 74], [58, 56],
];

function isNight(now: Date) {
  const h = now.getHours();
  return h >= 19 || h < 6;
}

export default function TownScreen({ ctx }: { ctx: Ctx }) {
  const t = ctx.game.town;
  const away = shipAway(ctx.game, ctx.today);
  const [picked, setPicked] = useState<Building | null>(null);
  const [night, setNight] = useState(() => isNight(ctx.now));
  const mapRef = useRef<HTMLDivElement>(null);
  const villagerEls = useRef<(HTMLElement | null)[]>([]);
  const villagers = useMemo(() => {
    const n = crowdSize(t.population);
    const rng = makeRng(`villagers:${n}`);
    // The villagers, then the Coven's witches (who aren't villagers and aren't on the roster).
    const roles = crowdRoles(t, n);
    let ordinary = 0;
    return Array.from({ length: roles.length }, (_, i) => {
      const role = roles[i];
      // ordinary villagers are counted on their own so they alternate man, woman, man ...
      // villagerSprite: even ordinary villagers are men, odd ones women. Building sprites don't say.
      const female = role ? null : ordinary % 2 === 1;
      const look = role ? roleSprite(role, i) : { src: villagerSprite(ordinary++), standIn: false };
      const a = WALK[Math.floor(rng() * WALK.length)];
      const b = WALK[Math.floor(rng() * WALK.length)];
      return {
        i,
        female,
        sprite: look.src,
        role,
        standIn: look.standIn,
        x1: a[0] + (rng() - 0.5) * 6,
        y1: a[1] + (rng() - 0.5) * 4,
        dx: b[0] - a[0],
        dy: b[1] - a[1],
        dur: 14 + rng() * 16,
        delay: -rng() * 20,
      };
    });
  }, [t.population, t.buildings]);

  const roles = useMemo(() => rosterRoles(t), [t]);
  const workers = picked ? [...roles.values()].filter((k) => k === picked.kind).length : 0;
  const sorted = [...t.buildings].sort((a, b) => slotPos(a.slot).y - slotPos(b.slot).y);
  const shownVamps = Math.min(5, t.vampires);

  return (
    <div className="stack">
      <VillageChip ctx={ctx} />
      <div className="map-wrap">
        <div ref={mapRef} className={`map ${night ? 'night' : ''}`} style={{ backgroundImage: `url(${art('vc_map_town_day_2')})` }}>
          {sorted.map((b) => {
            const p = slotPos(b.slot);
            return (
              <button
                key={b.id}
                className={`bldg ${b.status}`}
                style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.w * (KIND_SCALE[b.kind] ?? 1)}%`, zIndex: Math.round(p.y * 10) }}
                onClick={() => setPicked(b)}
                aria-label={`${BUILDING_INFO[b.kind].name}${b.status !== 'active' ? ` (${b.status})` : ''}`}
              >
                <img src={buildingArt(b, t, away)} alt="" draggable={false} />
              </button>
            );
          })}
          {villagers.map((v) => (
            <img
              key={v.i}
              ref={(el) => {
                villagerEls.current[v.i] = el;
              }}
              className={`villager${v.role ? ` role role-${v.role}` : ''}${v.standIn ? ' stand-in' : ''}`}
              src={v.sprite}
              alt={v.role ? ROLES[v.role].name : ''}
              style={
                {
                  left: `${v.x1}%`,
                  top: `${v.y1}%`,
                  zIndex: Math.round(v.y1 * 10) + 1,
                  '--dx': `${v.dx * 3.6}px`,
                  '--dy': `${v.dy * 6.4}px`,
                  animationDuration: `${v.dur}s, 0.6s`,
                  animationDelay: `${v.delay}s, 0s`,
                } as React.CSSProperties
              }
            />
          ))}
          {Array.from({ length: shownVamps }, (_, i) => (
            <img
              key={`v${i}`}
              className="vampire"
              src={art('vc_npc_vampire_silhouette')}
              alt="A vampire"
              style={{ left: `${76 + (i % 3) * 7 - (i > 2 ? 4 : 0)}%`, top: `${29 + Math.floor(i / 3) * 5}%`, animationDelay: `${i * 0.7}s` }}
            />
          ))}
          <VillagerChatter
            mapRef={mapRef}
            speakers={villagerEls}
            roles={villagers.map((v) => v.role)}
            color={t.lastColor ?? 'amber'}
            today={ctx.today}
            news={newsFor(ctx.game, ctx.today)}
            female={villagers.map((v) => v.female)}
            nameFor={(role, female) => speakerName(t, role === 'coven' ? null : role, female, Math.random)}
          />
          <button className="daynight" onClick={() => setNight((n) => !n)} aria-label={night ? 'Show day' : 'Show night'}>
            {night ? 'Night' : 'Day'}
          </button>
        </div>
        {picked &&
          // Drawn on the page itself so it floats in the middle of the screen, in front of the map.
          createPortal(
            <div className="panel picked" role="dialog" aria-label={BUILDING_INFO[picked.kind].name}>
              <img src={buildingArt(picked, t, away)} alt="" />
              <div>
                <h3>
                  {BUILDING_INFO[picked.kind].name}
                  {picked.status !== 'active' && <span className={`tag ${picked.status}`}>{picked.status}</span>}
                </h3>
                <p className="muted">{BUILDING_INFO[picked.kind].effect}</p>
                {picked.kind === 'dock' && away && (
                  <p className="small">
                    The ship is away fetching settlers. Back in {daysUntilSettlers(ctx.game, ctx.today)} day{daysUntilSettlers(ctx.game, ctx.today) === 1 ? '' : 's'}.
                  </p>
                )}
                {picked.kind in ROLES && picked.status === 'active' && workers > 0 && (
                  <p className="small">
                    {workers} villager{workers === 1 ? '' : 's'} also work{workers === 1 ? 's' : ''} here as {workers === 1 ? 'a ' : ''}
                    {ROLES[picked.kind as SpecialKind][workers === 1 ? 'name' : 'plural'].toLowerCase()}.
                  </p>
                )}
                {picked.kind === 'townhall' && <LostRecord lost={t.lost ?? []} />}
                {picked.status !== 'active' && (
                  <button className="btn small" onClick={() => ctx.setTab('build')}>
                    Restore in the build menu
                  </button>
                )}
              </div>
              <button className="close" onClick={() => setPicked(null)} aria-label="Close">
                ×
              </button>
            </div>,
            document.body,
          )}
      </div>

      <Roster town={t} />
      <GiverIntro ctx={ctx} />
    </div>
  );
}
