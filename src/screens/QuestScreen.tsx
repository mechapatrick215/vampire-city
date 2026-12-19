import { useState } from 'react';
import type { Ctx } from '../App';
import { device } from '../engine/device';
import { ICON } from '../art';
import Portrait from '../components/Portrait';
import { doAbandon, doPickQuest, doReroll, questData, specialQuestOpen, standIn } from '../engine/game';
import { GIVERS, giverOf } from '../engine/givers';
import { canChoose, habitDays, questProgress, review, unlockedLevel, weekWorkouts } from '../engine/quests';
import { isHabit, KG_TO_LB, offerLabel, questLevels, questReward, QUESTS, RULES, withBarracks } from '../engine/rules';
import { addDays, dayOfWeek, prettyDate, questWeekFor } from '../engine/time';
import { hasActive } from '../engine/town';
import type { ActiveQuest, QuestOffer } from '../engine/types';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function OfferCard({ ctx, offer, index }: { ctx: Ctx; offer: QuestOffer; index: number }) {
  const board = ctx.game.board;
  const max = Math.min(unlockedLevel(board, offer.type), questLevels(offer.type) - 1);
  const [level, setLevel] = useState(Math.min(offer.level, max));
  const reward = questReward(offer.type, level);
  const isMine = offer.type === 'mine';
  const isActive =
    board.active?.type === offer.type && board.active.level === level && (offer.type !== 'mine' || board.active.parts?.join() === offer.parts?.join());
  const choose = canChoose(board, ctx.today);
  const open = specialQuestOpen(ctx.game, offer.type);
  const bonus = hasActive(ctx.game.town, 'trainingyard');
  const giver = standIn(ctx.game, ctx.today, giverOf(offer));
  return (
    <li className={`card offer ${isActive ? 'chosen' : ''} ${open.ok ? '' : 'closed'}`}>
      <div className="giver">
        <Portrait id={giver} />
        <small>{GIVERS[giver].name}</small>
      </div>
      <div className="card-body">
        <h3>{QUESTS[offer.type].name}</h3>
        <p>{offerLabel({ type: offer.type, level, parts: offer.parts })}</p>
        {!open.ok && <p className="small muted">{open.reason}</p>}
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
        {isMine ? (
          <span className="reward azurite" aria-label={`${reward} azurite`}>
            <img src={ICON.azurite} alt="" />
            {reward}
          </span>
        ) : (
          <span className="reward">
            <img src={ICON.coin} alt="" />
            {withBarracks(reward, offer.type, bonus)}
          </span>
        )}
        <button
          className="btn small"
          disabled={isActive || !choose.ok || !open.ok}
          onClick={() => ctx.update((g) => doPickQuest(g, { type: offer.type, level, giver: offer.giver, parts: offer.parts }, ctx.today)) && ctx.toast('Quest accepted.')}
          aria-label={`Pick offer ${index + 1}`}
        >
          {isActive ? 'Active' : board.active ? 'Swap' : 'Pick'}
        </button>
      </div>
    </li>
  );
}

/** Day-by-day view under the progress bar, shaped for the kind of quest. */
function WeekView({ ctx, q }: { ctx: Ctx; q: ActiveQuest }) {
  const { workouts, body } = ctx.game;
  if (q.type === 'mine') {
    // One small view per part, each with its own progress.
    return (
      <>
        {(q.partQuests ?? []).map((part) => {
          const pq = { ...q, ...part, partQuests: undefined } as ActiveQuest;
          return (
            <div key={part.type}>
              <p className="part-label">
                <b>{QUESTS[part.type].name}</b> · {questProgress(pq, questData(ctx.game)).label}
              </p>
              <WeekView ctx={ctx} q={pq} />
            </div>
          );
        })}
      </>
    );
  }
  if (q.type === 'recovery') {
    const days = habitDays(q.weekStart);
    return (
      <div className="week habit" aria-label={`${device().name} ${device().recoveryName} per morning`}>
        {days.map((date, i) => {
          const r = ctx.game.recoveries?.[date];
          const green = r !== undefined && r >= RULES.greenRecovery;
          const mark = r === undefined ? '' : `${Math.round(r)}`;
          return (
            <div key={date} className={`day ${date === ctx.today ? 'today' : ''} ${date > ctx.today ? 'future' : ''}`}>
              <div className={`tick ${green ? 'yes' : mark ? 'no' : ''}`}>{mark}</div>
              <span>{DAYS[i]}</span>
            </div>
          );
        })}
      </div>
    );
  }
  if (isHabit(q.type)) {
    const days = habitDays(q.weekStart);
    return (
      <div className="week habit" aria-label="Answers per day">
        {days.map((date, i) => {
          const a = q.checkins?.[date];
          const mark = a === true ? '✓' : a === false || date < addDays(ctx.today, -1) ? '✗' : '';
          return (
            <div key={date} className={`day ${date === ctx.today ? 'today' : ''} ${date > ctx.today ? 'future' : ''}`}>
              <div className={`tick ${a === true ? 'yes' : mark ? 'no' : ''}`}>{mark}</div>
              <span>{DAYS[i]}</span>
            </div>
          );
        })}
      </div>
    );
  }
  if (q.type === 'weight') {
    const lb = (kg?: number) => (kg ? `${(kg * KG_TO_LB).toFixed(1)} lb` : 'unknown');
    return (
      <p className="small muted">
        Start: {lb(q.startWeightKg)} · Latest from {device().name}: {lb(body?.weightKg)}. Update your weight in {device().weightSource}; the quest uses your latest weight on Sunday.
      </p>
    );
  }
  const week = weekWorkouts(workouts, q.weekStart);
  const strain = q.type === 'strain';
  const perDay = DAYS.map((_, i) => {
    const ws = week.filter((w) => w.date === addDays(q.weekStart, i));
    return strain ? Math.max(0, ...ws.map((w) => w.strain ?? 0)) : ws.reduce((n, w) => n + w.minutes, 0);
  });
  const maxDay = strain ? 21 : Math.max(30, ...perDay);
  return (
    <div className="week" aria-label={strain ? 'Highest workout strain per day' : 'Workout minutes per day'}>
      {DAYS.map((d, i) => {
        const date = addDays(q.weekStart, i);
        return (
          <div key={d} className={`day ${date === ctx.today ? 'today' : ''} ${date > ctx.today ? 'future' : ''}`}>
            <div className="col">
              <div className={`colfill ${strain && perDay[i] >= q.target ? 'hit' : ''}`} style={{ height: `${(perDay[i] / maxDay) * 100}%` }} />
            </div>
            <span>{d}</span>
            <small>{perDay[i] ? (strain ? perDay[i].toFixed(1) : perDay[i]) : ''}</small>
          </div>
        );
      })}
    </div>
  );
}

export default function QuestScreen({ ctx }: { ctx: Ctx }) {
  const { board } = ctx.game;
  const data = questData(ctx.game);
  const q = board.active;
  const dow = dayOfWeek(ctx.today);
  const choose = canChoose(board, ctx.today);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const last = board.history[board.history.length - 1];
  const upcoming = ctx.today < board.weekStart;
  // On Sunday a habit quest from last week waits for the answer about Saturday before it pays out.
  const settling = Boolean(q) && q!.weekStart < questWeekFor(ctx.today);
  const needsWeight = (hasActive(ctx.game.town, 'watchtower') && ctx.game.bodyUnavailable) || false;
  const needsRecovery = (hasActive(ctx.game.town, 'apothecary') && ctx.game.recoveryUnavailable) || false;

  return (
    <div className="stack">
      <h1 className="title">Quest board</h1>
      <p className="muted">
        {upcoming ? `Next week starts ${prettyDate(board.weekStart)}. ` : `Week of ${prettyDate(board.weekStart)}. `}
        The week runs Sunday to Saturday, and Sunday workouts count.{' '}
        <button className="link" onClick={() => ctx.showRule('quests')}>
          How quests work
        </button>
      </p>

      {needsWeight && (
        <button className="notice" onClick={() => ctx.setTab('settings')}>
          Captain Parnassus can't see your weight yet.{' '}
          {device().kind === 'garmin' ? 'Enter your height in Settings and add a weight in Garmin Connect.' : 'Disconnect and reconnect WHOOP in Settings to share it.'}
        </button>
      )}

      {needsRecovery && (
        <button className="notice" onClick={() => ctx.setTab('settings')}>
          Wren can't see your {device().name} {device().recoveryName} yet.{' '}
          {device().kind === 'garmin' ? 'The last check could not read it from Garmin.' : 'Disconnect and reconnect WHOOP in Settings to share it.'}
        </button>
      )}

      {last && dow === 0 && !settling && (
        <div className={`panel result ${last.paid > 0 || (last.azurite ?? 0) > 0 ? 'good' : ''}`}>
          <img src={last.type === 'mine' ? ICON.azurite : ICON.coin} alt="" />
          <p>
            Last week: {QUESTS[last.type].name}, {Math.round(last.progress * 100)}% done.{' '}
            {last.outcome === 'abandoned'
              ? 'Abandoned.'
              : last.type === 'mine'
                ? last.azurite
                  ? `Paid ${last.azurite} azurite.`
                  : 'No azurite: both parts must be done.'
                : last.paid > 0
                  ? `Paid ${last.paid} gold.`
                  : 'No reward.'}
          </p>
        </div>
      )}

      {q && !upcoming && (
        <section className="panel active-quest">
          <div className="aq-head">
            <Portrait id={standIn(ctx.game, ctx.today, giverOf(q))} />
            <div>
              <h2>{QUESTS[q.type].name}</h2>
              <p className="muted">
                {GIVERS[standIn(ctx.game, ctx.today, giverOf(q))].name} · {offerLabel(q)} · reward {q.type === 'mine' ? q.reward : withBarracks(q.reward, q.type, hasActive(ctx.game.town, 'trainingyard'))} {q.type === 'mine' ? 'azurite' : 'gold'}{q.auto ? ' · started automatically' : ''}
              </p>
            </div>
          </div>
          {(() => {
            const p = questProgress(q, data);
            return (
              <>
                <div className="bar" role="progressbar" aria-valuenow={Math.round(p.fraction * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="fill" style={{ width: `${p.fraction * 100}%` }} />
                  {q.type !== 'mine' && <div className="half" title="50%: pays a third" />}
                </div>
                <p className="bar-label">
                  {p.label} · {Math.round(p.fraction * 100)}%
                </p>
              </>
            );
          })()}
          <WeekView ctx={ctx} q={q} />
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
            const r = review(q, data, ctx.today);
            const g = standIn(ctx.game, ctx.today, giverOf(q));
            return (
              <div className="captain">
                <Portrait id={g} />
                <p>
                  <b>{GIVERS[g].name}</b>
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
          onClick={() => ctx.update((g) => doReroll(g, ctx.today)) && ctx.toast('New offers posted.')}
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
                <span>{QUESTS[h.type].name}</span>
                <span className="muted right">
                  {h.outcome === 'abandoned' ? 'abandoned' : `${Math.round(h.progress * 100)}%, +${h.type === 'mine' ? `${h.azurite ?? 0} azurite` : h.paid}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
