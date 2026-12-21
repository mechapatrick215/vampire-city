import type { Ctx } from '../App';
import { cutscene } from '../art';
import { doDismissVampires, vampireNewsDue } from '../engine/game';

const CARD = {
  appear: {
    pic: 'vc_cut_vampires_appear',
    label: 'Vampires have come',
    title: 'Something stirs in the forest',
    lines: ['Red eyes between the pines. The vampires have come for the town.', 'Every bad night, they will take villagers. Sleep well to drive them out.'],
  },
  gone: {
    pic: 'vc_cut_vampires_gone',
    label: 'The vampires are gone',
    title: 'The last vampire is gone',
    lines: ['It knelt in the mud at dawn and blew away as ash in the morning light.', 'The town is free of them, for now. Keep sleeping well and it will stay that way.'],
  },
} as const;

/** Full-screen cutscene, shown once when the app opens after vampires came to a town that had none, or the last of them went. */
export default function VampireSplash({ ctx }: { ctx: Ctx }) {
  const news = vampireNewsDue(ctx.game);
  if (!news) return null;
  const c = CARD[news.kind];
  const pic = cutscene(c.pic);
  const close = () => ctx.update(doDismissVampires);
  return (
    <div className={`morale-splash vampires-${news.kind}`} role="dialog" aria-modal="true" aria-label={c.label}>
      <div className="cutscene">
        {pic && <img className="cut-pic" src={pic} alt="" />}
        <div className="morale-card">
          <small className="muted">The vampires</small>
          <h2>{c.title}</h2>
          {c.lines.map((l, i) => (
            <p key={i}>{l}</p>
          ))}
          <button className="btn" onClick={close}>
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
