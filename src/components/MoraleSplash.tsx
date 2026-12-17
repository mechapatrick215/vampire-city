import type { Ctx } from '../App';
import { cutscene, moonFor } from '../art';
import { doDismissMorale, moraleNewsDue } from '../engine/game';
import { MORALE_NIGHTS, moraleRank } from '../engine/morale';
import type { Morale } from '../engine/types';

const WORDS: Record<Morale, string> = {
  high: 'Spirits are high. Word of a thriving village travels, and newcomers may arrive in the morning.',
  medium: 'The villagers keep their heads down and get on with the work.',
  low: 'Spirits are low. Some villagers may give up and slip away in the night.',
};

/** Full-screen cutscene, shown once when the app opens after morale has changed: the town in its new mood, and what it means. */
export default function MoraleSplash({ ctx }: { ctx: Ctx }) {
  const news = moraleNewsDue(ctx.game);
  if (!news) return null;
  const rose = moraleRank(news.to) > moraleRank(news.from);
  const moons = (ctx.game.town.moons ?? []).slice(-MORALE_NIGHTS);
  const close = () => ctx.update(doDismissMorale);
  return (
    <div className={`morale-splash ${news.to}`} role="dialog" aria-modal="true" aria-label={`Morale has ${rose ? 'improved' : 'decreased'}`}>
      <div className="cutscene">
        {cutscene(`vc_cut_morale_${news.to}`) && <img className="cut-pic" src={cutscene(`vc_cut_morale_${news.to}`)!} alt="" />}
        <div className="morale-card">
          <small className="muted">Village morale</small>
          <h2>{rose ? 'Morale has improved' : 'Morale has decreased'}</h2>
          <p className="morale-change">
            <span className={`morale-word ${news.from}`}>{news.from}</span>
            <span aria-hidden="true">{rose ? '▲' : '▼'}</span>
            <span className={`morale-word ${news.to}`}>{news.to}</span>
          </p>
          <div className="morale-moons" aria-label="The last 7 nights">
            {moons.map((c, i) => (
              <img key={i} src={moonFor(c)} alt={c} />
            ))}
          </div>
          <p>{WORDS[news.to]}</p>
          <p className="small muted">Morale follows the moons of the last 7 nights: 4 green for high, 4 amber for medium, 4 red for low.</p>
          <button className="btn" onClick={close}>
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
