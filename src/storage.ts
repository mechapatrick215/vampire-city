import { get, set, del } from 'idb-keyval';
import type { GameState } from './engine/types';

const KEY = 'vampire-city-save';
const SESSION_KEY = 'vc_session';

/** The game save lives in the phone's IndexedDB. Use Settings > Export to keep a backup. */
export async function loadGame(): Promise<GameState | null> {
  try {
    return ((await get(KEY)) as GameState | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function saveGame(state: GameState): Promise<void> {
  try {
    await set(KEY, state);
  } catch {
    /* storage unavailable (private mode): keep playing in memory */
  }
}

export async function clearGame(): Promise<void> {
  try {
    await del(KEY);
  } catch {
    /* ignore */
  }
}

/** The encrypted WHOOP connection key. Only the server can read it. */
export function getSessionKey(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setSessionKey(v: string | null): void {
  try {
    if (v) localStorage.setItem(SESSION_KEY, v);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}
