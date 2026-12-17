import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Ctx } from '../App';
import { art, buildingArt, roleSprite, villagerSprite } from '../art';
import AzuriteSale from '../components/AzuriteSale';
import GiverIntro from '../components/GiverIntro';
import VillageChip from '../components/VillageChip';
import VillagerChatter from '../components/VillagerChatter';
import { newsFor } from '../engine/chatter';
import { azuriteKnown, daysUntilShip, doShutter, newFacesToday, shipAway, shipErrand, shutterCancelsQuest, villageRecords } from '../engine/game';
import { BUILDING_INFO, canShutterKind, RULES } from '../engine/rules';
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

/**
 * Once the town has had 120 villagers, the map of the whole region replaces the town map. The town sits in the middle
 * of it at 67% size (measured from the two pictures), so every building and villager keeps its place, just smaller.
 */
const REGION = { x: 16.5, y: 16.5, scale: 0.67 };

/** Extra spots that only exist on the region map, as % of the region map, for buildings past the planned 20. */
const REGION_SLOTS: { x: number; y: number; w: number }[] = [
  { x: 14, y: 10, w: 13 }, // the grassy clifftop to the north-west
  { x: 90, y: 44, w: 12 }, // the path leaving town to the east
  { x: 74, y: 87, w: 13 }, // the clearing to the south-east
  { x: 30, y: 93, w: 13 }, // the coast path to the south
];

function slotPos(slot: number, region = false) {
  if (slot < SLOTS.length) return SLOTS[slot];
  const extra = REGION_SLOTS[slot - SLOTS.length];
  if (region && extra) {
    // Region spots are drawn in the town's (smaller) frame like everything else, so convert them to its %.
    return { x: (extra.x - REGION.x) / REGION.scale, y: (extra.y - REGION.y) / REGION.scale, w: extra.w / REGION.scale };
  }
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
  const [confirmShutter, setConfirmShutter] = useState(false);
  const region = villageRecords(ctx.game).maxVillagers >= RULES.regionAt;
  const s = region ? REGION.scale : 1;
  const pick = (b: Building | null) => {
    setPicked(b);
    setConfirmShutter(false);
  };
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
  const sorted = [...t.buildings].sort((a, b) => slotPos(a.slot, region).y - slotPos(b.slot, region).y);
  const errand = shipErrand(ctx.game);
  const shipDays = daysUntilShip(ctx.game, ctx.today);
  const shownVamps = Math.min(5, t.vampires);

  return (
    <div className="stack">
      <VillageChip ctx={ctx} />
      <div className="map-wrap">
        <div ref={mapRef} className={`map ${night ? 'night' : ''}`} style={{ backgroundImage: `url(${art(region ? 'vc_map_region_day' : 'vc_map_town_day_2')})` }}>
          {/* The town itself: the whole map, or its middle once the region map shows. */}
          <div
            className="town-layer"
            style={region ? { left: `${REGION.x}%`, top: `${REGION.y}%`, width: `${REGION.scale * 100}%`, height: `${REGION.scale * 100}%` } : undefined}
          >
            {sorted.map((b) => {
              const p = slotPos(b.slot, region);
              return (
                <button
                  key={b.id}
                  className={`bldg ${b.status}`}
                  style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.w * (KIND_SCALE[b.kind] ?? 1)}%`, zIndex: Math.round(p.y * 10) }}
                  onClick={() => pick(b)}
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
                    '--dx': `${v.dx * 3.6 * s}px`,
                    '--dy': `${v.dy * 6.4 * s}px`,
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
          </div>
          <VillagerChatter
            mapRef={mapRef}
            speakers={villagerEls}
            roles={villagers.map((v) => v.role)}
            color={t.lastColor ?? 'amber'}
            today={ctx.today}
            news={newsFor(ctx.game, ctx.today)}
            female={villagers.map((v) => v.female)}
            nameFor={(role, female) => speakerName(t, role === 'coven' ? null : role, female, Math.random)}
            newcomers={Boolean(ctx.game.recruit) && away}
            arrivals={newFacesToday(ctx.game, ctx.today)}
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
                {picked.kind === 'dock' && away && errand === 'recruit' && (
                  <p className="small">
                    The ship is away fetching settlers. Back in {shipDays} day{shipDays === 1 ? '' : 's'}.
                  </p>
                )}
                {picked.kind === 'dock' && (errand === 'sale' || (!errand && azuriteKnown(ctx.game))) && <AzuriteSale ctx={ctx} />}
                {picked.kind in ROLES && picked.status === 'active' && workers > 0 && (
                  <p className="small">
                    {workers} villager{workers === 1 ? '' : 's'} also work{workers === 1 ? 's' : ''} here as {workers === 1 ? 'a ' : ''}
                    {ROLES[picked.kind as SpecialKind][workers === 1 ? 'name' : 'plural'].toLowerCase()}.
                  </p>
                )}
                {picked.kind === 'townhall' && <LostRecord lost={t.lost ?? []} />}
                {picked.status !== 'active' && (
                  <button className="btn small" onClick={() => ctx.setTab('build')}>
                    {picked.status === 'disused' && canShutterKind(picked.kind) ? 'Reopen' : 'Restore'} in the build menu
                  </button>
                )}
                {picked.status === 'active' && canShutterKind(picked.kind) && !confirmShutter && (
                  <button className="btn ghost small" onClick={() => setConfirmShutter(true)}>
                    Shutter
                  </button>
                )}
                {picked.status === 'active' && canShutterKind(picked.kind) && confirmShutter && (
                  <ShutterConfirm ctx={ctx} building={picked} onCancel={() => setConfirmShutter(false)} onDone={() => pick(null)} />
                )}
              </div>
              <button className="close" onClick={() => pick(null)} aria-label="Close">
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

/** The second step of shuttering: what closing the building gives up, and a last chance to keep it open. */
function ShutterConfirm({ ctx, building, onCancel, onDone }: { ctx: Ctx; building: Building; onCancel: () => void; onDone: () => void }) {
  const name = BUILDING_INFO[building.kind].name;
  const g = ctx.game;
  const lasting = building.kind === 'coven' || building.kind === 'outpost';
  const lost: string[] = [];
  if (building.kind === 'coven') {
    lost.push('The witches leave the streets, and you can’t hire them.');
    if (g.witches) lost.push('The witches already out hunting will still come back with their result.');
    lost.push(`Recruiting settlers goes back to ${RULES.recruitCost} gold.`);
  } else if (building.kind === 'outpost') {
    lost.push('The prospectors stop searching the hills for azurite.');
    lost.push('Villagers who prospected go back to their own trade.');
  } else {
    lost.push('Its effect on the town stops.');
    lost.push('Its quests are no longer offered.');
    if (shutterCancelsQuest(g, building.kind)) lost.push('Your quest from it this week is cancelled, with no reward.');
    lost.push('Villagers who worked there go back to their own trade.');
    lost.push(`It no longer counts toward the ${RULES.popPerSpecial} villagers needed per special building.`);
  }
  lost.push(`Reopening costs ${RULES.restoreCost} gold${lasting ? '' : ', and needs room under the building limit'}.`);
  const yes = () => {
    if (ctx.update((s) => doShutter(s, building.id, ctx.today))) {
      ctx.toast(`The ${name} is shuttered.`);
      onDone();
    }
  };
  return (
    <div className="shutter-confirm" role="alertdialog" aria-label={`Shutter the ${name}?`}>
      <b>Shutter the {name}?</b>
      <ul>
        {lost.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <div className="row">
        <button className="btn ghost small" onClick={onCancel}>
          Keep it open
        </button>
        <button className="btn small danger" onClick={yes}>
          Yes, shutter it
        </button>
      </div>
    </div>
  );
}
