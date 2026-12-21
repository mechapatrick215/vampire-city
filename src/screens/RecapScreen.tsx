import { useState } from 'react';
import type { Ctx } from '../App';
import { sleepValue } from '../engine/device';
import { art, ICON, moonFor } from '../art';
import Portrait from '../components/Portrait';
import { GIVERS } from '../engine/givers';
import { cutscenesToday, doReplayCutscenes } from '../engine/game';
import { prettyDate } from '../engine/time';
import type { Recap, RuleKey } from '../engine/types';

function Delta({ n, invert }: { n: number; invert?: boolean }) {
  if (n === 0) return <span className="delta">±0</span>;
  const good = invert ? n < 0 : n > 0;
  return <span className={`delta ${good ? 'up' : 'down'}`}>{n > 0 ? `+${n}` : n}</span>;
}

function RecapCard({ recap, ctx, hero }: { recap: Recap; ctx: Ctx; hero?: boolean }) {
  const rule = (r: RuleKey) => () => ctx.showRule(r);
  const popRule: RuleKey = recap.popAfter >= recap.popBefore ? 'growth' : recap.popAfter === 0 ? 'fall' : 'vampire-losses';
  return (
    <article className={`recap ${hero ? 'hero' : ''} ${recap.color ? `c-${recap.color}` : ''}`}>
      <header className="recap-head" style={hero ? { backgroundImage: `url(${art('vc_map_town_night')})` } : undefined}>
        <div className="recap-date">
          {prettyDate(recap.date)}
          {recap.debug && <span className="tag">test</span>}
        </div>
        {recap.color ? (
          <button className="moon" onClick={rule('sleep-color')} aria-label={`Sleep ${sleepValue(recap.performance)}, ${recap.color} night`}>
            <img src={moonFor(recap.color)} alt="" />
            <span className="perf">{sleepValue(recap.performance)}</span>
            <span className="moon-label">{recap.color} night</span>
          </button>
        ) : (
          <div className="moon">
            <img src={art('vc_bldg_dock_base')} alt="" />
            <span className="moon-label">Arrival</span>
          </div>
        )}
      </header>

      {recap.color && (
        <div className="tiles">
          <button className="tile" onClick={rule('gold')}>
            <img src={ICON.coin} alt="" />
            <b>+{recap.goldEarned}</b>
            <small>gold from {recap.workoutMinutes} min</small>
          </button>
          <button className="tile" onClick={rule(popRule)}>
            <img src="/art/woman_6.webp" alt="" className="tall" />
            <b>{recap.popAfter}</b>
            <small>
              villagers <Delta n={recap.popAfter - recap.popBefore} />
            </small>
          </button>
          <button className="tile" onClick={rule(recap.vampiresHidden ? 'warnings' : 'vampire-removal')}>
            <img src={ICON.skull} alt="" />
            <b>{recap.vampiresHidden ? '?' : recap.vampAfter}</b>
            <small>vampires {!recap.vampiresHidden && <Delta n={recap.vampAfter - recap.vampBefore} invert />}</small>
          </button>
        </div>
      )}

      <ul className="events">
        {recap.events.map((e, i) => (
          <li key={i} className={`ev ${e.tone || 'info'}`}>
            {e.rule ? (
              <button onClick={rule(e.rule)}>
                {e.text}
                <span className="why" aria-hidden="true">
                  ?
                </span>
              </button>
            ) : (
              <span>{e.text}</span>
            )}
            {e.rule === 'vampire-losses' && recap.taken && recap.taken.length > 0 && (
              <ul className="taken" aria-label="Taken in the night">
                <li className="taken-title">Taken in the night</li>
                {recap.taken.map((d, j) => (
                  <li key={j}>
                    <b>{d.name}</b>
                    <span>{d.job}</span>
                  </li>
                ))}
                <li className="taken-foot">Their names are kept at the Town Hall.</li>
              </ul>
            )}
            {e.rule === 'morale' && e.tone === 'bad' && recap.left && recap.left.length > 0 && (
              <ul className="taken" aria-label="Left town">
                <li className="taken-title">Left town</li>
                {recap.left.map((d, j) => (
                  <li key={j}>
                    <b>{d.name}</b>
                    <span>{d.job}</span>
                  </li>
                ))}
              </ul>
            )}
            {e.rule === 'morale' && e.tone === 'good' && !e.text.startsWith('Morale rose') && recap.joined && recap.joined.length > 0 && (
              <ul className="taken joined" aria-label="Arrived this morning">
                <li className="taken-title">Arrived this morning</li>
                {recap.joined.map((d, j) => (
                  <li key={j}>
                    <b>{d.name}</b>
                    <span>{d.job}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>

      <div className="captain">
        <Portrait id={recap.speaker ?? 'captain'} />
        <p>
          <b>{GIVERS[recap.speaker ?? 'captain'].name}</b>
          {recap.dialogue}
        </p>
      </div>
    </article>
  );
}

export default function RecapScreen({ ctx }: { ctx: Ctx }) {
  const recaps = [...ctx.game.recaps].reverse();
  const [showAll, setShowAll] = useState(false);
  const [latest, ...older] = recaps;
  const replay = cutscenesToday(ctx.game, ctx.today).length > 0;
  return (
    <div className="stack">
      <div className="title-row">
        <h1 className="title">Morning recap</h1>
        {replay && (
          <button className="replay-cut" onClick={() => ctx.update((g) => doReplayCutscenes(g, ctx.today))} aria-label="Watch today's cutscene again" title="Watch today's cutscene again">
            <img src={ICON.scroll} alt="" />
          </button>
        )}
      </div>
      {!ctx.connected && (
        <button className="notice" onClick={() => ctx.setTab('settings')}>
          Not connected to WHOOP or Garmin yet. Tap here to connect, or try the game with the test tools in Settings.
        </button>
      )}
      {latest ? <RecapCard recap={latest} ctx={ctx} hero /> : <p className="muted">No nights yet.</p>}
      {older.length > 0 && (
        <section>
          <h2 className="subtitle">Earlier nights</h2>
          <ul className="history">
            {(showAll ? older : older.slice(0, 7)).map((r) => (
              <li key={r.id}>
                <details>
                  <summary>
                    {r.color ? <img src={moonFor(r.color)} alt={`${r.color} night`} /> : <span className="spacer" />}
                    <span>{prettyDate(r.date)}</span>
                    <span className="muted">{r.color ? sleepValue(r.performance) : 'Arrival'}</span>
                    <span className="muted right">
                      {r.popAfter} villagers{r.goldEarned ? `, +${r.goldEarned} gold` : ''}
                    </span>
                  </summary>
                  <RecapCard recap={r} ctx={ctx} />
                </details>
              </li>
            ))}
          </ul>
          {!showAll && older.length > 7 && (
            <button className="btn ghost" onClick={() => setShowAll(true)}>
              Show all {older.length}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
