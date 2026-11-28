import type { Building, Color, Town } from './engine/types';

export const art = (name: string) => `/art/${name}.webp`;

export const ICON = {
  coin: art('icon_0'),
  green: art('icon_1'),
  amber: art('icon_2'),
  red: art('icon_6'),
  skull: art('icon_4'),
  scroll: art('icon_7'),
};

export const moonFor = (c: Color) => ICON[c];

export const VILLAGERS = Array.from({ length: 9 }, (_, i) => art(`villager_${i}`));

export function buildingArt(b: Building, town: Town): string {
  const v = b.variant || 'a';
  switch (b.kind) {
    case 'dock':
      return art('vc_bldg_dock_base');
    case 'townhall':
      return art('vc_bldg_townhall_base');
    case 'forestedge':
      return art(town.vampires > 0 || town.lastColor === 'red' ? 'vc_bldg_forestedge_ominous' : 'vc_bldg_forestedge_calm');
    case 'dwelling':
      if (b.status === 'ruin') return art(`vc_ruin_dwelling_${v}`);
      return art(b.status === 'disused' ? `vc_bldg_dwelling_${v}_disused` : `vc_bldg_dwelling_${v}`);
    default:
      if (b.status === 'ruin') return art(`vc_ruin_${b.kind}_base`);
      return art(`vc_bldg_${b.kind}_${b.status === 'disused' ? 'disused' : 'active'}`);
  }
}
