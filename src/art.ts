import manifest from './art-manifest.json';
import { GIVERS } from './engine/givers';
import type { Building, Color, CrowdKind, GiverId, Town } from './engine/types';
import { ROLES } from './engine/villagers';

export const art = (name: string) => `/art/${name}.webp`;

export const ICON = {
  coin: art('icon_0'),
  green: art('icon_1'),
  amber: art('icon_2'),
  red: art('icon_6'),
  skull: art('icon_4'),
  scroll: art('icon_7'),
  azurite: art('vc_icon_azurite'),
};

export const moonFor = (c: Color) => ICON[c];

/** Ordinary villagers: one sheet of men, one of women. */
export const MEN = Array.from({ length: manifest.men }, (_, i) => art(`man_${i}`));
export const WOMEN = Array.from({ length: manifest.women }, (_, i) => art(`woman_${i}`));

/** The i-th ordinary villager in the crowd: alternately a man and a woman, so the mix is half and half. */
export function villagerSprite(i: number): string {
  const list = i % 2 === 0 ? MEN : WOMEN;
  // step through each sheet with a stride so neighbours in the crowd don't look alike
  return list[(Math.floor(i / 2) * 5) % list.length];
}

const roleCounts: Partial<Record<CrowdKind, number>> = (manifest as { roles?: Partial<Record<CrowdKind, number>> }).roles ?? {};

/**
 * The picture for the i-th villager of a building's type (priest, fighter ...).
 * Until the real sprite sheet is added, an ordinary villager stands in, tinted by CSS (class `role-<kind>`).
 */
export function roleSprite(kind: CrowdKind, i: number): { src: string; standIn: boolean } {
  const n = roleCounts[kind] ?? 0;
  if (n > 0) return { src: art(`${ROLES[kind].file}_${i % n}`), standIn: false };
  // Witches stand in as townswomen; the others as any villager.
  if (kind === 'coven') return { src: WOMEN[(i * 3 + 2) % WOMEN.length], standIn: true };
  return { src: villagerSprite(i), standIn: true };
}

const hasArt = (file: string) => manifest.files.includes(file);

/** A cutscene picture (vc_cut_*), or null until it is drawn. */
export const cutscene = (file: string): string | null => (hasArt(file) ? art(file) : null);

/** Until their pictures are drawn, the Coven borrows the Apothecary and the Prospector's Outpost a dwelling. */
const STAND_IN: Partial<Record<Building['kind'], string>> = { coven: 'vc_bldg_apothecary_disused', outpost: 'vc_bldg_dwelling_c_disused' };

/** The picture of a building in use, or its stand-in. */
export function activeArt(kind: Building['kind']): string {
  if (kind === 'dwelling') return art('vc_bldg_dwelling_a');
  const file = `vc_bldg_${kind}_active`;
  return art(hasArt(file) || !STAND_IN[kind] ? file : STAND_IN[kind]!);
}

/** `shipAway`: the captain's ship is off at sea (settlers or azurite), so the dock stands empty. */
export function buildingArt(b: Building, town: Town, shipAway = false): string {
  const v = b.variant || 'a';
  switch (b.kind) {
    case 'dock':
      return art(shipAway ? 'vc_bldg_dock_empty' : 'vc_bldg_dock_base');
    case 'townhall':
      return art('vc_bldg_townhall_base');
    case 'forestedge':
      return art(town.vampires > 0 || town.lastColor === 'red' ? 'vc_bldg_forestedge_ominous' : 'vc_bldg_forestedge_calm');
    case 'dwelling':
      if (b.status === 'ruin') return art(`vc_ruin_dwelling_${v}`);
      return art(b.status === 'disused' ? `vc_bldg_dwelling_${v}_disused` : `vc_bldg_dwelling_${v}`);
    case 'mine':
      return activeArt(b.kind);
    case 'coven':
    case 'outpost':
      // Shuttered: the boarded-up picture once it is drawn.
      if (b.status !== 'active' && hasArt(`vc_bldg_${b.kind}_disused`)) return art(`vc_bldg_${b.kind}_disused`);
      return activeArt(b.kind);
    default:
      if (b.status === 'ruin') return art(`vc_ruin_${b.kind}_base`);
      return art(`vc_bldg_${b.kind}_${b.status === 'disused' ? 'disused' : 'active'}`);
  }
}

/**
 * A questgiver's face. Uses art/source/vc_npc_<id>_portrait.png once it is added;
 * until then a villager from their building (or a townswoman for the mayor) stands in.
 */
export function giverPortrait(id: GiverId): { src: string; standIn: boolean } {
  const g = GIVERS[id];
  const file = `vc_npc_${g.portrait}_portrait`;
  if (manifest.files.includes(file)) return { src: art(file), standIn: false };
  if (g.building) return { src: roleSprite(g.building, 0).src, standIn: true };
  return { src: WOMEN[(id === 'witch' ? 4 : 9) % WOMEN.length], standIn: true };
}
