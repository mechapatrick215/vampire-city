import { useState } from 'react';
import type { Ctx } from '../App';
import { ICON } from '../art';
import { villageRecords } from '../engine/game';
import VillageNamePrompt from './VillageNamePrompt';

/** The village's name above the map, its morale, and its records: most villagers, fewest villagers, most vampires. */
export default function VillageChip({ ctx }: { ctx: Ctx }) {
  const [renaming, setRenaming] = useState(false);
  const g = ctx.game;
  const r = villageRecords(g);
  const morale = g.town.morale ?? 'medium';
  // One entry per figure shown on the right of the chip; add more here.
  const stats: { title: string; icon: string; tall?: boolean; label: string; value: number | string }[] = [
    { title: 'Most villagers', icon: '/art/man_1.webp', tall: true, label: 'max', value: r.maxVillagers },
    { title: 'Fewest villagers', icon: '/art/woman_1.webp', tall: true, label: 'min', value: r.minVillagers },
    { title: 'Most vampires', icon: ICON.skull, label: 'max', value: r.maxVampires },
  ];
  return (
    <div className="panel village-chip">
      <div className="village-left">
        <button className="village-name" onClick={() => setRenaming(true)} aria-label="Rename the village">
          {g.villageName ?? 'Unnamed village'}
          {g.town.fallCount > 0 && <small> · settlement #{g.town.fallCount + 1}</small>}
        </button>
        <button className="village-morale" onClick={() => ctx.showRule('morale')} aria-label={`Morale: ${morale}`}>
          Morale <b className={`morale-word ${morale}`}>{morale}</b>
        </button>
      </div>
      <button className="village-records" onClick={() => ctx.showRule('records')} aria-label="Village records">
        {stats.map((x) => (
          <span key={x.title} title={x.title}>
            <img src={x.icon} alt="" className={x.tall ? 'tall' : ''} />
            <small>{x.label}</small> <b>{x.value}</b>
          </span>
        ))}
      </button>
      {renaming && <VillageNamePrompt ctx={ctx} onDone={() => setRenaming(false)} />}
    </div>
  );
}
