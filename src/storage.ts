import { get, set, del } from 'idb-keyval';
import type { DeviceKind } from './engine/device';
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

const DEVICE_KEY = 'vc_device';
const GARMIN_KEY = 'vc_garmin_key';
const GARMIN_TOKEN = 'vc_garmin_token';
const HEIGHT_KEY = 'vc_height_m';

function read(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

function write(k: string, v: string | null): void {
  try {
    if (v) localStorage.setItem(k, v);
    else localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}

/** Which wearable this phone plays with. Older saves have none: WHOOP. */
export function getDeviceKind(): DeviceKind {
  return read(DEVICE_KEY) === 'garmin' ? 'garmin' : 'whoop';
}

export function setDeviceKind(kind: DeviceKind): void {
  write(DEVICE_KEY, kind === 'garmin' ? 'garmin' : null);
}

/** The player's own Garmin Personal API key. It stays on this phone and is sent only to this app's server. */
export function getGarminKey(): string | null {
  return read(GARMIN_KEY);
}

export function setGarminKey(v: string | null): void {
  write(GARMIN_KEY, v);
  if (!v) write(GARMIN_TOKEN, null);
}

/** Garmin's day-long access token, kept so each check doesn't need a new one. */
export function getGarminToken(): string | null {
  return read(GARMIN_TOKEN);
}

export function setGarminToken(v: string | null): void {
  write(GARMIN_TOKEN, v);
}

/** Height in metres, typed in Settings: Garmin's Personal API doesn't share it. */
export function getHeightM(): number | null {
  const n = Number(read(HEIGHT_KEY));
  return Number.isFinite(n) && n > 0.5 && n < 2.6 ? n : null;
}

export function setHeightM(v: number | null): void {
  write(HEIGHT_KEY, v ? String(v) : null);
}
