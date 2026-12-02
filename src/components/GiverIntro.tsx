import type { Ctx } from '../App';
import { doDismissIntro, nextIntro } from '../engine/game';
import { GIVERS } from '../engine/givers';
import { INTROS } from '../engine/intros';
import Portrait from './Portrait';

/**
 * A questgiver pop-up on the Town screen: a new questgiver introducing themselves, once (the morning after their building
 * is first built, the mayor when she takes office, Otho when the town is complete), or the captain back with new settlers.
 */
export default function GiverIntro({ ctx }: { ctx: Ctx }) {
  const intro = nextIntro(ctx.game, ctx.today);
  if (!intro) return null;
  const giver = intro.giver;
  const text = intro.lines ? { heading: intro.heading ?? '', lines: intro.lines } : INTROS[giver];
  const close = () => ctx.update((g) => doDismissIntro(g, giver));
  if (!text) {
    close();
    return null;
  }
  return (
    <div className="sheet-backdrop">
      <div className="sheet intro" role="dialog" aria-modal="true" aria-label={text.heading}>
        <div className="checkin-head">
          <Portrait id={giver} className="big" />
          <div>
            <b>{GIVERS[giver].name}</b>
            <small className="muted">{GIVERS[giver].title}</small>
          </div>
        </div>
        <h3>{text.heading}</h3>
        {text.lines.map((l, i) => (
          <p key={i}>{l}</p>
        ))}
        <button className="btn" onClick={close}>
          Close
        </button>
      </div>
    </div>
  );
}
