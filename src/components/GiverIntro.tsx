import type { Ctx } from '../App';
import { doDismissIntro, introDue } from '../engine/game';
import { GIVERS } from '../engine/givers';
import { INTROS } from '../engine/intros';
import Portrait from './Portrait';

/** A new questgiver introduces themselves, once: the morning after their building is first built (or Otho, when the town is complete). */
export default function GiverIntro({ ctx }: { ctx: Ctx }) {
  const giver = introDue(ctx.game, ctx.today);
  if (!giver) return null;
  const text = INTROS[giver];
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
