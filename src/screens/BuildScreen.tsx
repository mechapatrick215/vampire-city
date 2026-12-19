import { useState } from 'react';
import type { Ctx } from '../App';
import { device } from '../engine/device';
import { activeArt, buildingArt, ICON } from '../art';
import AzuriteSale from '../components/AzuriteSale';
import Portrait from '../components/Portrait';
import StatBar from '../components/StatBar';
import {
  azuriteKnown,
  canHireWitches,
  canRecruit,
  covenOpen,
  daysUntilSettlers,
  daysUntilWitches,
  doBuild,
  doHireWitches,
  doRecruit,
  doRestore,
  mayorHere,
  othoHere,
  outpostOpen,
  recruitCost,
  type WitchPay,
} from '../engine/game';
import { BUILDING_INFO, buildCost, RULES, SPECIALS } from '../engine/rules';
import { activeSpecials, canBuild, canRestore, hasActive } from '../engine/town';
import type { BuildKind } from '../engine/types';

export default function BuildScreen({ ctx }: { ctx: Ctx }) {
  const t = ctx.game.town;
  // Cheapest first.
  const kinds: BuildKind[] = ['dwelling', ...SPECIALS];
  // The Mine joins the menu once Otho has arrived.
  if (othoHere(ctx.game, ctx.today)) kinds.push('mine');
  // The Coven once the witch has come, the Prospector's Outpost once Otho has told of the azurite in the hills.
  if (covenOpen(ctx.game, ctx.today)) kinds.push('coven');
  if (outpostOpen(ctx.game, ctx.today)) kinds.push('outpost');
  const [warnCoven, setWarnCoven] = useState(false);
  const options = kinds.sort((a, b) => buildCost(a) - buildCost(b));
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

      {(hasActive(t, 'coven') || ctx.game.witches) && <WitchCard ctx={ctx} />}
      {mayorHere(ctx.game, ctx.today) && <RecruitCard ctx={ctx} />}
      {azuriteKnown(ctx.game) && <SaleCard ctx={ctx} />}

      {broken.length > 0 && (
        <section>
          <h2 className="subtitle">Restore ({RULES.restoreCost} gold each)</h2>
          <ul className="cards">
            {broken.map((b) => (
              <RestoreCard key={b.id} ctx={ctx} id={b.id} />
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="subtitle">New buildings</h2>
        <ul className="cards">
          {options.map((k) => {
            const check = canBuild(t, k);
            const img = activeArt(k);
            const existing = t.buildings.find((b) => b.kind === k);
            return (
              <li key={k} className={`card ${existing && k !== 'dwelling' ? 'owned' : ''}`}>
                <img src={img} alt="" />
                <div className="card-body">
                  <h3>{BUILDING_INFO[k].name}</h3>
                  <p className="muted">{BUILDING_INFO[k].effect}</p>
                  {!check.ok && !check.noGold && <p className="small">{check.reason}</p>}
                </div>
                <button
                  className="btn buy"
                  disabled={!check.ok}
                  onClick={() =>
                    k === 'coven' ? setWarnCoven(true) : ctx.update((g) => doBuild(g, k, ctx.today)) && ctx.toast(`${BUILDING_INFO[k].name} built.`)
                  }
                >
                  <img src={ICON.coin} alt="" />
                  {buildCost(k)}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      {warnCoven && (
        <div className="sheet-backdrop" onClick={() => setWarnCoven(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Build the Witch’s Coven?" onClick={(e) => e.stopPropagation()}>
            <h3>Build the Witch’s Coven?</h3>
            <p>Witches make recruiting harder. Some settlers are uncomfortable with abilities they consider unnatural, so while the Coven stands, recruiting settlers costs {RULES.recruitCostWithCoven} gold instead of {RULES.recruitCost}.</p>
            <p className="muted">The Coven never falls into disuse on its own and stays through a fall. You can shutter it from the Town map if you change your mind.</p>
            <div className="row">
              <button className="btn ghost" onClick={() => setWarnCoven(false)}>
                Not now
              </button>
              <button
                className="btn"
                onClick={() => {
                  setWarnCoven(false);
                  if (ctx.update((g) => doBuild(g, 'coven', ctx.today))) ctx.toast(`${BUILDING_INFO.coven.name} built.`);
                }}
              >
                Build for {buildCost('coven')} gold
              </button>
            </div>
          </div>
        </div>
      )}
      <p className="muted small center">Gold comes from {device().name} workouts: 1 gold for every 2 minutes, any day of the week.</p>
    </div>
  );
}

/** A disused building or a ruin, brought back for 40 gold. Disused specials need room under the building limit. */
function RestoreCard({ ctx, id }: { ctx: Ctx; id: string }) {
  const t = ctx.game.town;
  const b = t.buildings.find((x) => x.id === id)!;
  const check = canRestore(t, id);
  return (
    <li className="card">
      <img src={buildingArt(b, t)} alt="" className={b.status} />
      <div className="card-body">
        <h3>
          {BUILDING_INFO[b.kind].name} <span className={`tag ${b.status}`}>{b.status}</span>
        </h3>
        <p className="muted">{BUILDING_INFO[b.kind].effect}</p>
        {!check.ok && !check.noGold && <p className="small">{check.reason}</p>}
      </div>
      <button
        className="btn buy"
        disabled={!check.ok}
        onClick={() => ctx.update((g) => doRestore(g, b.id, ctx.today)) && ctx.toast(`${BUILDING_INFO[b.kind].name} restored.`)}
      >
        <img src={ICON.coin} alt="" />
        {RULES.restoreCost}
      </button>
    </li>
  );
}

/** Captain Hargrave carries azurite to the mainland to sell. Offered once the town has had azurite. */
function SaleCard({ ctx }: { ctx: Ctx }) {
  return (
    <section>
      <h2 className="subtitle">Sell azurite</h2>
      <ul className="cards">
        <li className="card recruit">
          <Portrait id="captain" />
          <div className="card-body">
            <h3>Send azurite to the mainland</h3>
            <AzuriteSale ctx={ctx} />
          </div>
        </li>
      </ul>
    </section>
  );
}

/** The mayor's recruiting voyage: pay once, settlers arrive a week later. Shows the countdown while the ship is away. */
function RecruitCard({ ctx }: { ctx: Ctx }) {
  const g = ctx.game;
  const check = canRecruit(g, ctx.today);
  const days = daysUntilSettlers(g, ctx.today);
  return (
    <section>
      <h2 className="subtitle">Settlers</h2>
      <ul className="cards">
        <li className="card recruit">
          <Portrait id="mayor" />
          <div className="card-body">
            <h3>Recruit settlers</h3>
            {g.recruit ? (
              <p className="countdown">
                The ship is away. {g.recruit.count} new settlers arrive {days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}.
              </p>
            ) : g.sale ? (
              <p className="muted">The ship is away selling azurite. It can sail for settlers once it is back.</p>
            ) : (
              <p className="muted">
                Captain Hargrave sails to the mainland and comes back with {RULES.recruitCount} villagers in {RULES.recruitDays} days.
                {hasActive(g.town, 'coven') && ' Settlers are wary of the Coven, so it costs more.'}
              </p>
            )}
            {!check.ok && !check.noGold && !g.recruit && !g.sale && <p className="small">{check.reason}</p>}
            <button className="link small" onClick={() => ctx.showRule('recruit')}>
              How recruiting works
            </button>
          </div>
          <button
            className="btn buy"
            disabled={!check.ok}
            onClick={() => ctx.update((s) => doRecruit(s, ctx.today)) && ctx.toast('The ship has sailed. Settlers arrive in a week.')}
          >
            <img src={ICON.coin} alt="" />
            {recruitCost(g)}
          </button>
        </li>
      </ul>
    </section>
  );
}

/** Hire the Coven's witches to hunt a vampire, for gold or azurite. Shows a countdown while they are out. */
function WitchCard({ ctx }: { ctx: Ctx }) {
  const g = ctx.game;
  const days = daysUntilWitches(g, ctx.today);
  const hire = (pay: WitchPay) =>
    ctx.update((s) => doHireWitches(s, pay, ctx.today)) && ctx.toast('The witches have gone hunting. They will be back in two days.');
  const gold = canHireWitches(g, 'gold');
  const azurite = canHireWitches(g, 'azurite');
  const reason = [gold, azurite].find((c) => !c.ok && !c.short)?.reason;
  return (
    <section>
      <h2 className="subtitle">Witches</h2>
      <ul className="cards">
        <li className="card recruit witches">
          <Portrait id="witch" />
          <div className="card-body">
            <h3>Hire witches</h3>
            {g.witches ? (
              <p className="countdown">The witches are out hunting. They come back {days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}.</p>
            ) : (
              <p className="muted">
                They hunt one vampire and come back in {RULES.witchDays} days: {Math.round(RULES.witchChanceGold * 100)}% chance for gold,{' '}
                {Math.round(RULES.witchChanceAzurite * 100)}% for azurite.
              </p>
            )}
            {!g.witches && reason && <p className="small">{reason}</p>}
            <button className="link small" onClick={() => ctx.showRule('witches')}>
              How the witches work
            </button>
          </div>
          <div className="buy-pair">
            <button className="btn buy" disabled={!gold.ok} onClick={() => hire('gold')} aria-label={`Hire for ${RULES.witchGold} gold`}>
              <img src={ICON.coin} alt="" />
              {RULES.witchGold}
            </button>
            <button className="btn buy" disabled={!azurite.ok} onClick={() => hire('azurite')} aria-label={`Hire for ${RULES.witchAzurite} azurite`}>
              <img src={ICON.azurite} alt="" />
              {RULES.witchAzurite}
            </button>
          </div>
        </li>
      </ul>
    </section>
  );
}
