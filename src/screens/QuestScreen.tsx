import { useState } from 'react';
import type { Ctx } from '../App';
import { art, ICON } from '../art';
import { doAbandon, doPickQuest, doReroll } from '../engine/game';
import { canChoose, questProgress, review, weekWorkouts } from '../engine/quests';
import { QUEST_LADDERS, questLabel, questReward, questTarget, RULES } from '../engine/rules';
import { addDays, dayOfWeek, prettyDate } from '../engine/time';
import { hasActive } from '../engine/town';
import type { QuestOffer } from '../engine/types';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function OfferCard({ ctx, offer, index }: { ctx: Ctx; offer: QuestOffer; index: number }) {
  const board = ctx.game.board;
  const max = Math.min(board.unlocked[offer.type], QUEST_LADDERS[offer.type].targets.length - 1);
  const [level, setLevel] = useState(offer.level);
  const target = questTarget(offer.type, level);
  const reward = questReward(offer.type, level);
  const isActive = board.active?.type === offer.type && board.active.level === level;
  const choose = canChoose(board, ctx.today);
  const bonus = hasActive(ctx.game.town, 'trainingyard');
  return (
    <li className={`card offer ${isActive ? 'chosen' : ''}`}>
      <img src={ICON.scroll} alt="" className="icon" />
      <div className="card-body">
        <h3>{QUEST_LADDERS[offer.type].name}</h3>
        <p>{questLabel(offer.type, target)}</p>
        <div className="level">
          <button className="btn tiny ghost" disabled={level <= 0} onClick={() => setLevel(level - 1)} aria-label="Easier">
            −
          </button>
          <span>
            Level {level + 1}
            {max > 0 ? ` of ${max + 1}` : ''}
          </span>
          <button className="btn tiny ghost" disabled={level >= max} onClick={() => setLevel(level + 1)} aria-label="Harder">
            +
          </button>
        </div>
      </div>
      <div className="offer-side">
        <span className="reward">
          <img src={ICON.coin} alt="" />
          {bonus ? Math.round(reward * (1 + RULES.trainingYardBonus)) : reward}
        </span>
        <button
          className="btn small"
          disabled={isActive || !choose.ok}
          onClick={() => ctx.update((g) => doPickQuest(g, { type: offer.type, level }, ctx.today)) && ctx.toast('Quest accepted.')}
          aria-label={`Pick offer ${index + 1}`}
        >
          {isActive ? 'Active' : board.active ? 'Swap' : 'Pick'}
        </button>
      </div>
    </li>
  );
}

export default function QuestScreen({ ctx }: { ctx: Ctx }) {
  const { board, workouts } = ctx.game;
  const q = board.active;
  const dow = dayOfWeek(ctx.today);
  const choose = canChoose(board, ctx.today);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const week = weekWorkouts(workouts, board.weekStart);
  const perDay = DAYS.map((_, i) => week.filter((w) => w.date === addDays(board.weekStart, i)).reduce((n, w) => n + w.minutes, 0));
  const maxDay = Math.max(30, ...perDay);
  const last = board.history[board.history.length - 1];
  const upcoming = ctx.today < board.weekStart;

  return (
    <div className="stack">
      <h1 className="title">Quest board</h1>
      <p className="muted">
        {upcoming ? `Next week starts ${prettyDate(board.weekStart)}. ` : `Week of ${prettyDate(board.weekStart)}. `}
        Workouts count Monday to Saturday.{' '}
        <button className="link" onClick={() => ctx.showRule('quests')}>
          How quests work
        </button>
      </p>

      {last && dow === 0 && (
        <div className={`panel result ${last.paid > 0 ? 'good' : ''}`}>
          <img src={ICON.coin} alt="" />
          <p>
            Last week: {QUEST_LADDERS[last.type].name}, {Math.round(last.progress * 100)}% done.{' '}
            {last.outcome === 'abandoned' ? 'Abandoned.' : last.paid > 0 ? `Paid ${last.paid} gold.` : 'No reward.'}
          </p>
        </div>
      )}

      {q && !upcoming && (
        <section className="panel active-quest">
          <div className="aq-head">
            <img src={ICON.scroll} alt="" />
            <div>
              <h2>{QUEST_LADDERS[q.type].name}</h2>
              <p className="muted">
                {questLabel(q.type, q.target)} · reward {q.reward} gold{q.auto ? ' · started automatically' : ''}
              </p>
            </div>
          </div>
          {(() => {
            const p = questProgress(q, workouts);
            return (
              <>
                <div className="bar" role="progressbar" aria-valuenow={Math.round(p.fraction * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="fill" style={{ width: `${p.fraction * 100}%` }} />
                  <div className="half" title="50%: pays a third" />
                </div>
                <p className="bar-label">
                  {p.label} · {Math.round(p.fraction * 100)}%
                </p>
              </>
            );
          })()}
          <div className="week" aria-label="Workout minutes per day">
            {DAYS.map((d, i) => {
              const date = addDays(board.weekStart, i);
              return (
                <div key={d} className={`day ${date === ctx.today ? 'today' : ''} ${date > ctx.today ? 'future' : ''}`}>
                  <div className="col">
                    <div className="colfill" style={{ height: `${(perDay[i] / maxDay) * 100}%` }} />
                  </div>
                  <span>{d}</span>
                  <small>{perDay[i] || ''}</small>
                </div>
              );
            })}
          </div>
          {!confirmAbandon ? (
            <button className="btn ghost small" onClick={() => setConfirmAbandon(true)}>
              Abandon quest
            </button>
          ) : (
            <div className="confirm">
              <span>Abandon? You can pick a new quest tomorrow.</span>
              <button className="btn small danger" onClick={() => ctx.update((g) => doAbandon(g, ctx.today)) && setConfirmAbandon(false)}>
                Abandon
              </button>
              <button className="btn small ghost" onClick={() => setConfirmAbandon(false)}>
                Keep it
              </button>
            </div>
          )}
        </section>
      )}

      {q && !upcoming && dow >= 3 && (
        <section className="panel review">
          <h2 className="subtitle">Midweek review</h2>
          {(() => {
            const r = review(q, workouts, ctx.today);
            return (
              <div className="captain">
                <img src={art('vc_npc_captain_portrait')} alt="The ship captain" />
                <p>
                  <b>Captain</b>
                  {r.pace} {r.comment}
                </p>
              </div>
            );
          })()}
        </section>
      )}

      <section>
        <h2 className="subtitle">{upcoming ? "Next week's offers" : "This week's offers"}</h2>
        {!choose.ok && <p className="muted small">{choose.reason}</p>}
        {choose.ok && q && !upcoming && <p className="muted small">You can swap for free until Wednesday night.</p>}
        <ul className="cards">
          {board.offers.map((o, i) => (
            <OfferCard key={`${board.weekStart}-${board.rerolled}-${i}`} ctx={ctx} offer={o} index={i} />
          ))}
        </ul>
        <button
          className="btn ghost"
          disabled={board.rerolled || ctx.game.town.gold < RULES.rerollCost}
          onClick={() => ctx.update(doReroll) && ctx.toast('New offers posted.')}
        >
          {board.rerolled ? 'Rerolled this week' : `Reroll offers (${RULES.rerollCost} gold)`}
        </button>
      </section>

      {board.history.length > 0 && (
        <section>
          <h2 className="subtitle">Past quests</h2>
          <ul className="history plain">
            {[...board.history].reverse().slice(0, 8).map((h, i) => (
              <li key={i}>
                <span>{prettyDate(h.weekStart)}</span>
                <span>{QUEST_LADDERS[h.type].name}</span>
                <span className="muted right">
                  {h.outcome === 'abandoned' ? 'abandoned' : `${Math.round(h.progress * 100)}%, +${h.paid}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
