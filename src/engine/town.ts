import { buildCost, canShutterKind, isLasting, RULES, SPECIALS } from './rules';
import type { Building, BuildingKind, BuildKind, SpecialKind, Town } from './types';

const START_KINDS: { kind: BuildingKind; variant?: 'a' | 'b' | 'c' }[] = [
  { kind: 'dock' },
  { kind: 'townhall' },
  { kind: 'forestedge' },
  { kind: 'dwelling', variant: 'a' },
  { kind: 'dwelling', variant: 'b' },
  { kind: 'dwelling', variant: 'c' },
];

export function startingBuildings(): Building[] {
  return START_KINDS.map((b, i) => ({ id: `start-${i}`, kind: b.kind, variant: b.variant, status: 'active', slot: i }));
}

export function newTown(): Town {
  return {
    population: RULES.startPopulation,
    gold: 0,
    vampires: 0,
    redWarnings: 0,
    vampiresRevealed: false,
    greenStreak: 0,
    buildings: startingBuildings(),
    fallCount: 0,
    lastColor: null,
    azurite: 0,
    moons: [],
    morale: 'medium',
  };
}

export function cloneTown(t: Town): Town {
  const c: Town = { ...t, buildings: t.buildings.map((b) => ({ ...b })) };
  if (t.roster) c.roster = [...t.roster];
  if (t.lost) c.lost = [...t.lost];
  if (t.moons) c.moons = [...t.moons];
  return c;
}

export function activeDwellings(t: Town): Building[] {
  return t.buildings.filter((b) => b.kind === 'dwelling' && b.status === 'active');
}

export function populationCap(t: Town): number {
  return activeDwellings(t).length * RULES.perDwellingCap;
}

export function activeSpecials(t: Town): Building[] {
  return t.buildings.filter((b) => (SPECIALS as string[]).includes(b.kind) && b.status === 'active');
}

/** Is this building standing in town (built at any time; lasting buildings never go away)? */
export function hasBuilt(t: Town, kind: BuildingKind): boolean {
  return t.buildings.some((b) => b.kind === kind && b.status !== 'ruin');
}

export function hasActive(t: Town, kind: BuildingKind): boolean {
  return t.buildings.some((b) => b.kind === kind && b.status === 'active');
}

export function nextSlot(t: Town): number {
  const used = new Set(t.buildings.map((b) => b.slot));
  let s = 0;
  while (used.has(s)) s++;
  return s;
}

/** Dwellings the current population needs (50 villagers each). */
export function dwellingsNeeded(t: Town): number {
  return Math.ceil(t.population / RULES.perDwellingCap);
}

/** Most dwellings you may own right now: what the population needs, plus one spare. Ruins don't count. */
export function maxDwellings(t: Town): number {
  return dwellingsNeeded(t) + RULES.spareDwellings;
}

export function standingDwellings(t: Town): number {
  return t.buildings.filter((b) => b.kind === 'dwelling' && b.status !== 'ruin').length;
}

/** Special buildings in use, for the 30-villagers-per-special rule. Shuttered, disused and ruined ones don't count. */
export function standingSpecials(t: Town): number {
  return activeSpecials(t).length;
}

/** Villagers needed before a new building of this kind can be raised: 30 per special counting the new one, 200 for the Mine, none for dwellings. */
export function minPopulation(t: Town, kind: BuildKind): number {
  if (kind === 'mine') return RULES.minePopulation;
  if (kind === 'dwelling' || kind === 'coven' || kind === 'outpost') return 0;
  return (standingSpecials(t) + 1) * RULES.popPerSpecial;
}

/** Can a new building of this kind be raised? Specials are one of each (restore the old one instead). */
export function canBuild(t: Town, kind: BuildKind): { ok: boolean; reason?: string; noGold?: boolean } {
  if (kind === 'dwelling' && standingDwellings(t) >= maxDwellings(t)) {
    return { ok: false, reason: `${t.population} villagers need ${dwellingsNeeded(t)} dwellings. You can have one spare, so no more for now.` };
  }
  if (kind !== 'dwelling') {
    const existing = t.buildings.find((b) => b.kind === kind);
    if (existing) return { ok: false, reason: existing.status === 'active' ? 'Already built' : 'Restore it instead' };
  }
  const need = minPopulation(t, kind);
  if (t.population < need) {
    const reason =
      kind === 'mine'
        ? `The Mine needs ${need} villagers. You have ${t.population}.`
        : `Special building number ${standingSpecials(t) + 1} needs ${need} villagers (${RULES.popPerSpecial} per special building). You have ${t.population}.`;
    return { ok: false, reason };
  }
  const cost = buildCost(kind);
  if (t.gold < cost) return { ok: false, reason: `Needs ${cost} gold`, noGold: true };
  return { ok: true };
}

export function build(t: Town, kind: BuildKind, id: string): Town {
  const check = canBuild(t, kind);
  if (!check.ok) throw new Error(check.reason);
  const next = cloneTown(t);
  next.gold -= buildCost(kind);
  const variants = ['a', 'b', 'c'] as const;
  const dwellCount = t.buildings.filter((b) => b.kind === 'dwelling').length;
  next.buildings.push({
    id,
    kind,
    status: 'active',
    slot: nextSlot(t),
    variant: kind === 'dwelling' ? variants[dwellCount % 3] : undefined,
  });
  return next;
}

/**
 * Can this building be brought back into use? A disused special (shuttered, or fallen idle) needs room under the
 * 30-villagers-per-special rule, like a new one. Ruins and dwellings are never gated.
 */
export function canRestore(t: Town, buildingId: string): { ok: boolean; reason?: string; noGold?: boolean } {
  const b = t.buildings.find((x) => x.id === buildingId);
  if (!b || b.status === 'active') return { ok: false, reason: 'Nothing to restore' };
  if (b.status === 'disused' && (SPECIALS as string[]).includes(b.kind)) {
    const need = (standingSpecials(t) + 1) * RULES.popPerSpecial;
    if (t.population < need) {
      return { ok: false, reason: `Reopening it makes ${standingSpecials(t) + 1} special buildings in use, which needs ${need} villagers. You have ${t.population}.` };
    }
  }
  if (t.gold < RULES.restoreCost) return { ok: false, reason: `Needs ${RULES.restoreCost} gold`, noGold: true };
  return { ok: true };
}

export function restore(t: Town, buildingId: string): Town {
  const check = canRestore(t, buildingId);
  if (!check.ok) throw new Error(check.reason);
  const next = cloneTown(t);
  next.gold -= RULES.restoreCost;
  next.buildings.find((x) => x.id === buildingId)!.status = 'active';
  return next;
}

/** Close a building: it stands disused until reopened for 40 gold. */
export function shutter(t: Town, buildingId: string): Town {
  const b = t.buildings.find((x) => x.id === buildingId);
  if (!b || b.status !== 'active' || !canShutterKind(b.kind)) throw new Error('That building can’t be shuttered.');
  const next = cloneTown(t);
  next.buildings.find((x) => x.id === buildingId)!.status = 'disused';
  return next;
}

/**
 * The town falls: new settlers arrive and start from the starting state (gold and azurite back to 0).
 * Everything else from the old town stays behind as ruins that can be restored for 40 gold,
 * except the Mine, the Coven and the Prospector's Outpost, which stay standing and active.
 */
export function fallTown(t: Town): Town {
  const fresh = newTown();
  const startIds = new Set(fresh.buildings.map((b) => b.id));
  const ruins = t.buildings
    .filter((b) => !startIds.has(b.id))
    .map((b) => (isLasting(b.kind) ? { ...b } : { ...b, status: 'ruin' as const }));
  const out: Town = { ...fresh, buildings: [...fresh.buildings, ...ruins], fallCount: t.fallCount + 1 };
  // The dead are remembered through a fall; the new settlers are named when they land (see syncRoster).
  if (t.lost) out.lost = t.lost;
  if (t.nextVillagerId) out.nextVillagerId = t.nextVillagerId;
  if (t.roster) out.roster = [];
  // Morale is about the player's nights, not the buildings: it carries on.
  if (t.moons) out.moons = [...t.moons];
  if (t.morale) out.morale = t.morale;
  return out;
}
