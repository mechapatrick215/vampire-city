import { useState } from 'react';
import type { Ctx } from '../App';
import { ICON } from '../art';
import { canSellAzurite, daysUntilShip, doSellAzurite } from '../engine/game';
import { RULES } from '../engine/rules';

const when = (days: number) => (days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`);

/**
 * Send azurite to the mainland on Captain Hargrave's ship: pick how many, 200 gold each, paid when the ship comes back
 * a week later. Only offered once the town has had azurite; the ship makes one voyage at a time.
 */
export default function AzuriteSale({ ctx }: { ctx: Ctx }) {
  const g = ctx.game;
  const have = g.town.azurite ?? 0;
  const [n, setN] = useState(1);
  const count = Math.max(1, Math.min(n, have));
  const check = canSellAzurite(g, count);
  if (g.sale) {
    return (
      <p className="countdown">
        The ship is away with {g.sale.azurite} azurite. It comes back with {g.sale.gold} gold {when(daysUntilShip(g, ctx.today))}.
      </p>
    );
  }
  const sell = () =>
    ctx.update((s) => doSellAzurite(s, count, ctx.today)) &&
    ctx.toast(`The ship has sailed with ${count} azurite. It comes back with the gold in ${RULES.saleDays} days.`);
  return (
    <div className="sale">
      <p className="muted">
        Captain Hargrave sells azurite on the mainland for {RULES.azuriteGold} gold each and brings the gold back in {RULES.saleDays} days. The ship
        can't fetch settlers while it's away.
      </p>
      {check.ok || have > 0 ? (
        <div className="sale-row">
          <div className="stepper" role="group" aria-label="Azurite to send">
            <button className="btn ghost small" onClick={() => setN(count - 1)} disabled={count <= 1} aria-label="One less">
              −
            </button>
            <span>
              <img src={ICON.azurite} alt="" /> {count}
              <small className="muted"> of {have}</small>
            </span>
            <button className="btn ghost small" onClick={() => setN(count + 1)} disabled={count >= have} aria-label="One more">
              +
            </button>
          </div>
          <button className="btn buy" disabled={!check.ok} onClick={sell} aria-label={`Send ${count} azurite for ${count * RULES.azuriteGold} gold`}>
            <img src={ICON.coin} alt="" />
            {count * RULES.azuriteGold}
          </button>
        </div>
      ) : null}
      {!check.ok && <p className="small">{check.reason}</p>}
    </div>
  );
}
