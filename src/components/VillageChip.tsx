import type { Ctx } from '../App';
import { ICON } from '../art';
import { villageRecords } from '../engine/game';
import { populationCap } from '../engine/town';

/**
 * The one chip pinned to the top of the town page: the village's name and morale,
 * today's gold (and azurite), population and vampires, and the village records.
 * Each figure opens the rule behind it. The name is changed in Settings, not here.
 */
export default function VillageChip({ ctx }: { ctx: Ctx }) {
  const g = ctx.game;
  const t = g.town;
  const r = villageRecords(g);
  const cap = populationCap(t);
  const morale = t.morale ?? 'medium';
  // Azurite shows once the town has a way to find it, or has some.
  const mine = (t.azurite ?? 0) > 0 || t.buildings.some((b) => b.kind === 'mine' || b.kind === 'outpost');
  // One entry per record on the bottom line; add more here.
  const records: {
    title: string;
    icon: string;
    tall?: boolean;
    label: string;
    value: number | string;
  }[] = [
    {
      title: 'Most villagers',
      icon: '/art/man_1.webp',
      tall: true,
      label: 'max',
      value: r.maxVillagers,
    },
    {
      title: 'Fewest villagers',
      icon: '/art/woman_1.webp',
      tall: true,
      label: 'min',
      value: r.minVillagers,
    },
    {
      title: 'Most vampires',
      icon: ICON.skull,
      label: 'max',
      value: r.maxVampires,
    },
  ];
  return (
    <div className="panel village-chip">
      <div className="village-top">
        <span className="village-name">
          {g.villageName ?? 'Unnamed village'}
          {t.fallCount > 0 && <small> · settlement #{t.fallCount + 1}</small>}
        </span>
        <button className="village-morale" onClick={() => ctx.showRule('morale')} aria-label={`Morale: ${morale}`}>
          Morale <b className={`morale-word ${morale}`}>{morale}</b>
        </button>
      </div>
      <div className="village-now">
        <button className="vstat" onClick={() => ctx.showRule('gold')} aria-label={`${t.gold} gold`}>
          <img src={ICON.coin} alt="" />
          <b>{t.gold}</b>
        </button>
        {mine && (
          <button className="vstat azurite" onClick={() => ctx.showRule('azurite')} aria-label={`${t.azurite ?? 0} azurite`}>
            <img src={ICON.azurite} alt="" />
            <b>{t.azurite ?? 0}</b>
          </button>
        )}
        <button className="vstat" onClick={() => ctx.showRule('cap')} aria-label={`Population ${t.population} of ${cap}`}>
          <img src="/art/man_1.webp" alt="" className="tall" />
          <b>
            {t.population}
            <small>/{cap}</small>
          </b>
        </button>
        <button
          className={`vstat ${t.vampires > 0 ? 'danger' : t.redWarnings > 0 && !t.vampiresRevealed ? 'warn' : ''}`}
          onClick={() => ctx.showRule(t.vampiresRevealed ? 'vampire-losses' : 'warnings')}
          aria-label={t.vampiresRevealed ? `${t.vampires} vampires` : `Vampire warnings ${t.redWarnings} of 2`}
        >
          <img src={ICON.skull} alt="" />
          <b>{t.vampiresRevealed ? t.vampires : t.redWarnings > 0 ? `${'!'.repeat(Math.min(2, t.redWarnings))}` : '?'}</b>
        </button>
      </div>
      <button className="village-records" onClick={() => ctx.showRule('records')} aria-label="Village records">
        <span className="records-label">Records</span>
        {records.map((x) => (
          <span key={x.title} title={x.title}>
            <img src={x.icon} alt="" className={x.tall ? 'tall' : ''} />
            <small>{x.label}</small> <b>{x.value}</b>
          </span>
        ))}
      </button>
    </div>
  );
}
