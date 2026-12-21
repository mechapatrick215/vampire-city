import { useCallback, useEffect, useRef, useState } from 'react';
import { applySync, markRecapsSeen, newGame, tick } from './engine/game';
import { deviceDate } from './engine/time';
import type { GameState, RuleKey } from './engine/types';
import { deviceStatus, fetchHealth, isStandalone, NotConnected } from './api';
import { clearGame, getDeviceKind, loadGame, saveGame, setDeviceKind, setSessionKey } from './storage';
import { setDevice } from './engine/device';
import { ICON } from './art';
import { newerBuildDeployed } from './version';
import RecapScreen from './screens/RecapScreen';
import TownScreen from './screens/TownScreen';
import BuildScreen from './screens/BuildScreen';
import QuestScreen from './screens/QuestScreen';
import CodexScreen from './screens/CodexScreen';
import SettingsScreen from './screens/SettingsScreen';
import RuleSheet from './components/RuleSheet';
import CheckinPrompt from './components/CheckinPrompt';
import MoraleSplash from './components/MoraleSplash';
import ShipSplash from './components/ShipSplash';
import VampireSplash from './components/VampireSplash';
import { moraleNewsDue, shipNewsDue, vampireNewsDue } from './engine/game';
import VillageNamePrompt from './components/VillageNamePrompt';

// The rules and wording follow the wearable this phone plays with.
setDevice(getDeviceKind());

export type Tab = 'recap' | 'town' | 'build' | 'quests' | 'codex' | 'settings';

export interface Banner {
  kind: 'connected' | 'error' | 'info';
  text: string;
  key?: string;
  /** Remember the dismissal under this localStorage key, so the banner doesn't come back. */
  remember?: string;
}

const BROWSER_NOTE = 'vc_browser_note_dismissed';

/** On a phone, outside the home-screen app: that app keeps its own save, separate from this one. */
function separateBrowserCopy(): boolean {
  if (isStandalone()) return false;
  try {
    if (localStorage.getItem(BROWSER_NOTE)) return false;
  } catch {
    return false;
  }
  return window.matchMedia?.('(pointer: coarse)').matches ?? false;
}

/** Reload once into the newer deploy, so a copy left open for days doesn't keep running old rules. */
async function reloadIfOutdated(): Promise<void> {
  if (!(await newerBuildDeployed())) return;
  try {
    // Never loop: if the reload still brings back the old code (a stale cache), give up until next launch.
    if (sessionStorage.getItem('vc_reloaded_for_update')) return;
    sessionStorage.setItem('vc_reloaded_for_update', '1');
  } catch {
    return;
  }
  location.reload();
}

export interface Ctx {
  game: GameState;
  today: string;
  now: Date;
  connected: boolean;
  syncing: boolean;
  syncError: string | null;
  update: (fn: (g: GameState) => GameState) => boolean;
  sync: () => Promise<void>;
  showRule: (r: RuleKey) => void;
  setTab: (t: Tab) => void;
  setConnected: (c: boolean) => void;
  resetGame: () => Promise<void>;
  replaceGame: (g: GameState) => void;
  toast: (t: string) => void;
}

const SYNC_EVERY_MS = 2 * 60_000;

export default function App() {
  const [game, setGame] = useState<GameState | null>(null);
  const [tab, setTabState] = useState<Tab>('town');
  const [connected, setConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [rule, setRule] = useState<RuleKey | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const gameRef = useRef<GameState | null>(null);
  const lastSync = useRef(0);
  const syncingRef = useRef(false);

  const commit = useCallback((next: GameState) => {
    gameRef.current = next;
    setGame(next);
    void saveGame(next);
  }, []);

  const toast = useCallback((t: string) => {
    setToastText(t);
    window.setTimeout(() => setToastText((cur) => (cur === t ? null : cur)), 3500);
  }, []);

  const update = useCallback(
    (fn: (g: GameState) => GameState) => {
      if (!gameRef.current) return false;
      try {
        commit(fn(gameRef.current));
        return true;
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e));
        return false;
      }
    },
    [commit, toast],
  );

  const sync = useCallback(async () => {
    const g = gameRef.current;
    if (!g || syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    setSyncError(null);
    try {
      const startMs = Date.parse(g.startedAt);
      const fromLast = g.lastSyncAt ? Date.parse(g.lastSyncAt) - 4 * 86400_000 : startMs;
      const start = new Date(Math.max(startMs, fromLast)).toISOString();
      const data = await fetchHealth(start, deviceDate());
      const before = gameRef.current!;
      const next = applySync(before, data, new Date(), deviceDate());
      commit(next);
      setConnected(true);
      lastSync.current = Date.now();
      const fresh = next.recaps.length - before.recaps.length;
      if (fresh > 0) setTabState('recap');
    } catch (e) {
      if (e instanceof NotConnected) {
        setConnected(false);
        setSyncError(e.message);
      } else {
        setSyncError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [commit]);

  // Start up: read a WHOOP sign-in result from the address, load the save, sync.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const hash = new URLSearchParams(location.hash.slice(1));
      const key = hash.get('vcsession');
      const err = hash.get('whoop_error');
      if (key || err) history.replaceState(null, '', location.pathname);
      if (key) {
        setSessionKey(key);
        setDeviceKind('whoop');
        setDevice('whoop');
        setBanner(
          isStandalone()
            ? { kind: 'info', text: 'WHOOP connected.' }
            : {
                kind: 'connected',
                text: 'WHOOP connected. If you play from the home-screen app and it still says "Not connected", tap Copy key, then paste it in the app under Settings.',
                key,
              },
        );
      } else if (err) {
        setBanner({ kind: 'error', text: `WHOOP sign-in did not finish: ${err}` });
      } else if (separateBrowserCopy()) {
        setBanner({
          kind: 'info',
          text: 'You are playing in the browser. The home-screen app keeps its own town, so quests picked here do not show up there (and the other way round). Play from one of them, or move your town with Settings > Export and Import backup.',
          remember: BROWSER_NOTE,
        });
      }
      void reloadIfOutdated();

      const today = deviceDate();
      const saved = await loadGame();
      if (cancelled) return;
      const g = tick(saved ?? newGame(new Date(), today), today);
      commit(g);
      if (g.recaps.some((r) => !r.seen)) setTabState('recap');

      const ok = await deviceStatus();
      if (cancelled) return;
      setConnected(ok);
      if (ok) await sync();
    })();
    return () => {
      cancelled = true;
    };
  }, [commit, sync]);

  // Check WHOOP or Garmin again whenever the app comes back to the foreground.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== 'visible' || !gameRef.current) return;
      void reloadIfOutdated();
      update((g) => tick(g, deviceDate()));
      if (connected && Date.now() - lastSync.current > SYNC_EVERY_MS) void sync();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [connected, sync, update]);

  const setTab = useCallback(
    (t: Tab) => {
      if (tab === 'recap' && t !== 'recap') update(markRecapsSeen);
      setTabState(t);
      window.scrollTo(0, 0);
    },
    [tab, update],
  );

  if (!game) return <div className="splash">Lighting the torches...</div>;

  const ctx: Ctx = {
    game,
    today: deviceDate(),
    now: new Date(),
    connected,
    syncing,
    syncError,
    update,
    sync,
    showRule: setRule,
    setTab,
    setConnected,
    toast,
    replaceGame: commit,
    resetGame: async () => {
      await clearGame();
      commit(tick(newGame(new Date(), deviceDate()), deviceDate()));
      setTabState('recap');
    },
  };

  const unseen = game.recaps.filter((r) => !r.seen).length;
  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: 'recap', label: 'Morning', icon: ICON.green },
    { id: 'town', label: 'Town', icon: '/art/vc_bldg_townhall_base.webp' },
    { id: 'build', label: 'Build', icon: ICON.coin },
    { id: 'quests', label: 'Quests', icon: ICON.scroll },
    { id: 'codex', label: 'Codex', icon: '/art/vc_bldg_library_active.webp' },
  ];

  return (
    <div className="app">
      {banner && (
        <div className={`banner banner-${banner.kind}`}>
          <p>{banner.text}</p>
          <div className="banner-actions">
            {banner.key && (
              <button
                className="btn small"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(banner.key!);
                    toast('Key copied. Paste it in the home-screen app under Settings.');
                  } catch {
                    toast('Could not copy. Long-press the key in Settings instead.');
                  }
                }}
              >
                Copy key
              </button>
            )}
            <button
              className="btn small ghost"
              onClick={() => {
                if (banner.remember) {
                  try {
                    localStorage.setItem(banner.remember, '1');
                  } catch {
                    /* ignore */
                  }
                }
                setBanner(null);
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="screen">
        {tab === 'recap' && <RecapScreen ctx={ctx} />}
        {tab === 'town' && <TownScreen ctx={ctx} />}
        {tab === 'build' && <BuildScreen ctx={ctx} />}
        {tab === 'quests' && <QuestScreen ctx={ctx} />}
        {tab === 'codex' && <CodexScreen ctx={ctx} />}
        {tab === 'settings' && <SettingsScreen ctx={ctx} />}
      </main>

      <nav className="tabbar" aria-label="Screens">
        {tabs.map((t) => (
          <button key={t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)} aria-current={tab === t.id}>
            <img src={t.icon} alt="" />
            <span>{t.label}</span>
            {t.id === 'recap' && unseen > 0 && <i className="dot" aria-label={`${unseen} new`} />}
          </button>
        ))}
        <button className={`tab ${tab === 'settings' ? 'on' : ''}`} onClick={() => setTab('settings')} aria-current={tab === 'settings'}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              fill="currentColor"
              d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1c.5.4 1.1.7 1.7 1l.4 2.5h4l.4-2.5c.6-.3 1.2-.6 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"
              transform="translate(-1 0)"
            />
          </svg>
          <span>Settings</span>
          {!connected && <i className="dot warn" aria-label="Not connected" />}
        </button>
      </nav>

      {rule ? (
        <RuleSheet rule={rule} onClose={() => setRule(null)} />
      ) : !game.villageName ? (
        // New games name the village first; older saves are asked once, the next time they open.
        <VillageNamePrompt ctx={ctx} />
      ) : moraleNewsDue(game) ? (
        <MoraleSplash ctx={ctx} />
      ) : vampireNewsDue(game) ? (
        // Vampires coming or going are shown after the morale cutscene, before the ship.
        <VampireSplash ctx={ctx} />
      ) : shipNewsDue(game) ? (
        // If morale changed the same day, the ship comes in after the morale cutscene is closed.
        <ShipSplash ctx={ctx} />
      ) : (
        <CheckinPrompt ctx={ctx} />
      )}
      {toastText && (
        <div className="toast" role="status">
          {toastText}
        </div>
      )}
    </div>
  );
}
