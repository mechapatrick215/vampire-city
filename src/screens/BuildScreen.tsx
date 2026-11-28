import type { Ctx } from '../App';
import { art, buildingArt, ICON } from '../art';
import StatBar from '../components/StatBar';
import { doBuild, doRestore } from '../engine/game';
import { BUILDING_INFO, RULES, SPECIALS } from '../engine/rules';
import { activeSpecials, canBuild } from '../engine/town';
import type { SpecialKind } from '../engine/types';

export default function BuildScreen({ ctx }: { ctx: Ctx }) {
  const t = ctx.game.town;
  const options: (SpecialKind | 'dwelling')[] = ['dwelling', ...SPECIALS];
  const broken = t.buildings.filter((b) => b.status !== 'active');
  const perBuilding = activeSpecials(t).length ? Math.floor(t.population / activeSpecials(t).length) : null;

  return (
    <div className="stack">
      <StatBar ctx={ctx} />
      <h1 className="title">Build</h1>
      {perBuilding !== null && perBuilding < 20 && (
        <button className="notice warn" onClick={() => ctx.showRule('disuse')}>
          {perBuilding} villagers per building. Below 15, buildings may fall into disuse.
        </button>
      )}

      {broken.length > 0 && (
        <section>
          <h2 className="subtitle">Restore ({RULES.restoreCost} gold each)</h2>
          <ul className="cards">
            {broken.map((b) => (
              <li key={b.id} className="card">
                <img src={buildingArt(b, t)} alt="" className={b.status} />
                <div className="card-body">
                  <h3>
                    {BUILDING_INFO[b.kind].name} <span className={`tag ${b.status}`}>{b.status}</span>
                  </h3>
                  <p className="muted">{BUILDING_INFO[b.kind].effect}</p>
                </div>
                <button
                  className="btn buy"
                  disabled={t.gold < RULES.restoreCost}
                  onClick={() => ctx.update((g) => doRestore(g, b.id, ctx.today)) && ctx.toast(`${BUILDING_INFO[b.kind].name} restored.`)}
                >
                  <img src={ICON.coin} alt="" />
                  {RULES.restoreCost}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="subtitle">New buildings ({RULES.buildCost} gold each)</h2>
        <ul className="cards">
          {options.map((k) => {
            const check = canBuild(t, k);
            const img = k === 'dwelling' ? art('vc_bldg_dwelling_a') : art(`vc_bldg_${k}_active`);
            const existing = t.buildings.find((b) => b.kind === k);
            return (
              <li key={k} className={`card ${existing && k !== 'dwelling' ? 'owned' : ''}`}>
                <img src={img} alt="" />
                <div className="card-body">
                  <h3>{BUILDING_INFO[k].name}</h3>
                  <p className="muted">{BUILDING_INFO[k].effect}</p>
                  {!check.ok && check.reason !== `Needs ${RULES.buildCost} gold` && <p className="small">{check.reason}</p>}
                </div>
                <button
                  className="btn buy"
                  disabled={!check.ok}
                  onClick={() => ctx.update((g) => doBuild(g, k, ctx.today)) && ctx.toast(`${BUILDING_INFO[k].name} built.`)}
                >
                  <img src={ICON.coin} alt="" />
                  {RULES.buildCost}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <p className="muted small center">Gold comes from WHOOP workouts: 1 gold per minute, Monday to Saturday.</p>
    </div>
  );
}
