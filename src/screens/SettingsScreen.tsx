import { useState } from 'react';
import type { Ctx } from '../App';
import { whoopLogout } from '../api';
import { replayNight, simulateNight, simulateWorkout } from '../engine/game';
import { colorFor } from '../engine/rules';
import { prettyDate } from '../engine/time';
import type { GameState } from '../engine/types';
import { getSessionKey, setSessionKey } from '../storage';

export default function SettingsScreen({ ctx }: { ctx: Ctx }) {
  const [perf, setPerf] = useState(90);
  const [minutes, setMinutes] = useState(30);
  const [pasted, setPasted] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [replay, setReplay] = useState<string | null>(null);
  const g = ctx.game;
  const lastNight = [...g.nights].reverse().find((n) => n.townBefore);

  const exportSave = () => {
    const blob = new Blob([JSON.stringify(g, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `vampire-city-${ctx.today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const importSave = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as GameState;
      if (data.version !== 1 || !data.town || !data.board) throw new Error('bad file');
      ctx.replaceGame(data);
      ctx.toast('Save restored.');
    } catch {
      ctx.toast('That file is not a Vampire City save.');
    }
  };

  return (
    <div className="stack">
      <h1 className="title">Settings</h1>

      <section className="panel">
        <h2 className="subtitle">WHOOP</h2>
        {ctx.connected ? (
          <>
            <p>
              <span className="ok-dot" /> Connected.{' '}
              {g.lastSyncAt ? `Last checked ${new Date(g.lastSyncAt).toLocaleString()}.` : 'Not checked yet.'}
            </p>
            <div className="row">
              <button className="btn" disabled={ctx.syncing} onClick={() => void ctx.sync()}>
                {ctx.syncing ? 'Checking...' : 'Check WHOOP now'}
              </button>
              <button
                className="btn ghost"
                onClick={async () => {
                  await whoopLogout();
                  ctx.setConnected(false);
                  ctx.toast('Disconnected from WHOOP.');
                }}
              >
                Disconnect
              </button>
            </div>
          </>
        ) : (
          <>
            <p>Connect WHOOP so your sleep and workouts run the town.</p>
            <a className="btn" href="/api/whoop/login">
              Connect WHOOP
            </a>
            <details className="small-details">
              <summary>Connected in Chrome but this app still says not connected?</summary>
              <p className="muted small">
                After signing in, Chrome shows a Copy key button. Copy it, then paste it here.
              </p>
              <textarea value={pasted} onChange={(e) => setPasted(e.target.value.trim())} placeholder="Paste key" rows={3} />
              <button
                className="btn small"
                disabled={pasted.length < 40}
                onClick={async () => {
                  setSessionKey(pasted);
                  setPasted('');
                  ctx.setConnected(true);
                  await ctx.sync();
                }}
              >
                Use this key
              </button>
            </details>
          </>
        )}
        {ctx.syncError && <p className="error small">{ctx.syncError}</p>}
        {getSessionKey() && ctx.connected && (
          <details className="small-details">
            <summary>Show connection key</summary>
            <p className="muted small">Paste this into another copy of the app to connect it. Keep it private.</p>
            <textarea readOnly value={getSessionKey() || ''} rows={3} onFocus={(e) => e.target.select()} />
          </details>
        )}
      </section>

      <section className="panel">
        <h2 className="subtitle">Your save</h2>
        <p className="muted small">The town is saved on this phone. Export a backup now and then.</p>
        <div className="row">
          <button className="btn ghost" onClick={exportSave}>
            Export backup
          </button>
          <label className="btn ghost">
            Import backup
            <input type="file" accept="application/json" hidden onChange={(e) => void importSave(e.target.files?.[0])} />
          </label>
        </div>
      </section>

      <section className="panel debug">
        <h2 className="subtitle">Test tools</h2>
        <p className="muted small">These add pretend data marked "test", so you can try the game without waiting for a night.</p>
        <label className="field">
          <span>
            Sleep performance: <b>{perf}%</b> ({colorFor(perf)})
          </span>
          <input type="range" min={30} max={100} value={perf} onChange={(e) => setPerf(Number(e.target.value))} />
        </label>
        <button
          className="btn"
          onClick={() => {
            if (ctx.update((s) => simulateNight(s, perf, new Date(), ctx.today))) ctx.setTab('recap');
          }}
        >
          Simulate a night
        </button>
        <label className="field">
          <span>
            Workout minutes: <b>{minutes}</b>
          </span>
          <input type="range" min={5} max={120} step={5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
        </label>
        <button className="btn ghost" onClick={() => ctx.update((s) => simulateWorkout(s, minutes, new Date())) && ctx.toast(`Added a ${minutes}-minute test workout.`)}>
          Add a test workout
        </button>
        <button
          className="btn ghost"
          disabled={!lastNight}
          onClick={() => {
            if (!lastNight) return;
            const r = replayNight(lastNight)!;
            const same = JSON.stringify(r.town) === JSON.stringify(g.nights[g.nights.length - 1] === lastNight ? g.town : r.town);
            setReplay(
              `Replayed ${prettyDate(lastNight.date)} (${lastNight.performance}%): ${r.events.map((e) => e.text).join(' ')}${same ? ' Same result as the real night.' : ''}`,
            );
          }}
        >
          Replay the last night
        </button>
        {replay && <p className="small replay">{replay}</p>}
        {!confirmReset ? (
          <button className="btn ghost danger-text" onClick={() => setConfirmReset(true)}>
            Start a new game
          </button>
        ) : (
          <div className="confirm">
            <span>Erase this town for good? Export a backup first if unsure.</span>
            <button
              className="btn small danger"
              onClick={async () => {
                await ctx.resetGame();
                setConfirmReset(false);
              }}
            >
              Erase
            </button>
            <button className="btn small ghost" onClick={() => setConfirmReset(false)}>
              Cancel
            </button>
          </div>
        )}
      </section>
      <p className="muted small center">Vampire City v0.1 · started {new Date(g.startedAt).toLocaleDateString()}</p>
    </div>
  );
}
