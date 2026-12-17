import type { Ctx } from '../App';
import { cutscene, ICON } from '../art';
import { doDismissShip, shipNewsDue } from '../engine/game';
import { GIVERS } from '../engine/givers';
import Portrait from './Portrait';

/**
 * Full-screen cutscene, shown once when the app opens after Captain Hargrave's ship comes back: with settlers from a
 * recruiting voyage, or with gold from selling azurite. Both use the same picture of the ship coming into harbor.
 */
export default function ShipSplash({ ctx }: { ctx: Ctx }) {
  const news = shipNewsDue(ctx.game);
  if (!news) return null;
  const pic = cutscene('vc_cut_ship_return');
  const [first, ...rest] = news.lines;
  const close = () => ctx.update(doDismissShip);
  return (
    <div className="morale-splash ship" role="dialog" aria-modal="true" aria-label={news.heading}>
      <div className="cutscene">
        {pic && <img className="cut-pic" src={pic} alt="" />}
        <div className="morale-card">
          <small className="muted">The harbor</small>
          <h2>{news.heading}</h2>
          <div className="ship-giver">
            <Portrait id="captain" />
            <div>
              <b>{GIVERS.captain.name}</b>
              <i>{first}</i>
            </div>
          </div>
          {rest.map((l, i) => (
            <p key={i} className="small">
              {l}
            </p>
          ))}
          <p className="ship-gain">
            {news.kind === 'sale' ? (
              <>
                <span>
                  <img src={ICON.azurite} alt="azurite" /> −{news.azurite}
                </span>
                <span>
                  <img src={ICON.coin} alt="gold" /> +{news.gold}
                </span>
              </>
            ) : (
              news.gain
            )}
          </p>
          <button className="btn" onClick={close}>
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
