import type { Ctx } from '../App';
import { checkinDue, doCheckin, questData } from '../engine/game';
import { GIVERS, giverOf } from '../engine/givers';
import { questProgress } from '../engine/quests';
import { HABIT_QUESTION, QUESTS } from '../engine/rules';
import { dayOfWeek, DAY_NAMES } from '../engine/time';
import Portrait from './Portrait';

/**
 * The morning question for habit quests (reading, holy books), including the habit parts of a mine quest.
 * It always asks about yesterday; a day the player never answers counts as "no".
 */
export default function CheckinPrompt({ ctx }: { ctx: Ctx }) {
  const due = checkinDue(ctx.game, ctx.today);
  const q = ctx.game.board.active;
  if (!due || !q) return null;
  const giver = giverOf(q);
  const p = questProgress(q, questData(ctx.game));
  const part = q.type === 'mine' ? ` (${QUESTS[due.type].name})` : '';
  const settles = dayOfWeek(ctx.today) === 0;
  const answer = (yes: boolean) => ctx.update((g) => doCheckin(g, due.date, yes, ctx.today, due.type)) && ctx.toast(yes ? 'Noted. Well done.' : 'Noted. Tonight is a new chance.');
  return (
    <div className="sheet-backdrop">
      <div className="sheet checkin" role="dialog" aria-modal="true" aria-label="Quest check-in">
        <div className="checkin-head">
          <Portrait id={giver} />
          <div>
            <b>{GIVERS[giver].name}</b>
            <small className="muted">
              {QUESTS[q.type].name}
              {part} · {p.label}
            </small>
          </div>
        </div>
        <h3>{HABIT_QUESTION[due.type]}</h3>
        <p className="muted small">
          That's {DAY_NAMES[dayOfWeek(due.date)]}.{settles ? ' This is the last day of the quest; it pays out once you answer.' : ''}
        </p>
        <div className="checkin-actions">
          <button className="btn" onClick={() => answer(true)}>
            Yes
          </button>
          <button className="btn ghost" onClick={() => answer(false)}>
            No
          </button>
        </div>
      </div>
    </div>
  );
}
