import type { GiverId, QuestType, SpecialKind } from './types';

/** The people who hand out quests. Portraits live in art/source as vc_npc_<portrait>_portrait.png. */
export const GIVERS: Record<GiverId, { name: string; title: string; portrait: string; building?: SpecialKind }> = {
  captain: { name: 'Captain Hargrave', title: 'The ship’s captain', portrait: 'captain' },
  mayor: { name: 'Mayor Mara Voss', title: 'Mayor of the town', portrait: 'mayor' },
  watch: { name: 'Captain Parnassus', title: 'Watch Commander', portrait: 'watch', building: 'watchtower' },
  scholar: { name: 'Master Edric Quill', title: 'Keeper of the Library', portrait: 'scholar', building: 'library' },
  herbalist: { name: 'Wren Thistlewood', title: 'The herbalist', portrait: 'herbalist', building: 'apothecary' },
  priest: { name: 'Father Anselm', title: 'Priest of the Temple', portrait: 'priest', building: 'temple' },
  guard: { name: 'Captain Bram Ostrander', title: 'Captain of the Guard', portrait: 'guard', building: 'trainingyard' },
  otho: { name: 'Otho', title: 'Dealer in precious metals', portrait: 'otho' },
  witch: { name: 'Mother Agnes Rook', title: 'Elder of the Coven', portrait: 'witch' },
};

/** Who gives each special building's quest. Default quests come from the captain or the mayor. */
export const QUEST_GIVER: Partial<Record<QuestType, GiverId>> = {
  weight: 'watch',
  reading: 'scholar',
  clean: 'herbalist',
  recovery: 'herbalist',
  scripture: 'priest',
  strain: 'guard',
  mine: 'otho',
};

export function giverOf(q: { type: QuestType; giver?: GiverId }): GiverId {
  return QUEST_GIVER[q.type] ?? q.giver ?? 'captain';
}
