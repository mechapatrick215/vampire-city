import type { Ctx } from '../App';
import { ICON } from '../art';
import { populationCap } from '../engine/town';

/** Gold (and azurite once the Mine or the Prospector's Outpost is built), population and vampire counters. Each one opens the rule behind it. */
export default function StatBar({ ctx }: { ctx: Ctx }) {
  const t = ctx.game.town;
  const cap = populationCap(t);
  // Azurite shows once the town has a way to find it, or has some.
  const mine = (t.azurite ?? 0) > 0 || t.buildings.some((b) => b.kind === 'mine' || b.kind === 'outpost');
  return (
    <div className={`statbar ${mine ? 'four' : ''}`}>
      <button className="stat" onClick={() => ctx.showRule('gold')} aria-label={`${t.gold} gold`}>
        <img src={ICON.coin} alt="" />
        <b>{t.gold}</b>
      </button>
      {mine && (
        <button className="stat azurite" onClick={() => ctx.showRule('azurite')} aria-label={`${t.azurite ?? 0} azurite`}>
          <img src={ICON.azurite} alt="" />
          <b>{t.azurite ?? 0}</b>
        </button>
      )}
      <button className="stat" onClick={() => ctx.showRule('cap')} aria-label={`Population ${t.population} of ${cap}`}>
        <img src="/art/man_1.webp" alt="" className="tall" />
        <b>
          {t.population}
          <small>/{cap}</small>
        </b>
      </button>
      <button
        className={`stat ${t.vampires > 0 ? 'danger' : t.redWarnings > 0 && !t.vampiresRevealed ? 'warn' : ''}`}
        onClick={() => ctx.showRule(t.vampiresRevealed ? 'vampire-losses' : 'warnings')}
        aria-label={t.vampiresRevealed ? `${t.vampires} vampires` : `Vampire warnings ${t.redWarnings} of 2`}
      >
        <img src={ICON.skull} alt="" />
        <b>{t.vampiresRevealed ? t.vampires : t.redWarnings > 0 ? `${'!'.repeat(Math.min(2, t.redWarnings))}` : '?'}</b>
      </button>
    </div>
  );
}
