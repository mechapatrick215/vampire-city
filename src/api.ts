import type { BodyRecord, SleepRecord, WorkoutRecord } from './engine/types';
import { getDeviceKind, getGarminKey, getGarminToken, getHeightM, getSessionKey, setDeviceKind, setGarminKey, setGarminToken, setSessionKey } from './storage';

export class NotConnected extends Error {}

function headers(): Record<string, string> {
  const k = getSessionKey();
  return k ? { 'X-VC-Session': k } : {};
}

export async function whoopStatus(): Promise<boolean> {
  try {
    const r = await fetch('/api/whoop/status', { headers: headers(), credentials: 'same-origin' });
    if (!r.ok) return false;
    return Boolean((await r.json()).connected);
  } catch {
    return Boolean(getSessionKey());
  }
}

export async function fetchWhoop(start: string): Promise<{ sleeps: SleepRecord[]; workouts: WorkoutRecord[]; body?: BodyRecord | null; recoveryOk?: boolean }> {
  const r = await fetch(`/api/whoop/data?start=${encodeURIComponent(start)}`, { headers: headers(), credentials: 'same-origin' });
  const body = await r.json().catch(() => ({}));
  if (r.status === 401) throw new NotConnected(body.error || 'Not connected to WHOOP.');
  if (!r.ok) throw new Error(body.error || `Sync failed (${r.status})`);
  if (body.session) setSessionKey(body.session);
  // An older backend sends no body field at all: leave the saved height and weight alone.
  return {
    sleeps: body.sleeps || [],
    workouts: body.workouts || [],
    body: 'body' in body ? body.body : undefined,
    recoveryOk: 'recoveryOk' in body ? Boolean(body.recoveryOk) : undefined,
  };
}

export async function whoopLogout(): Promise<void> {
  setSessionKey(null);
  await fetch('/api/whoop/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => undefined);
}

export function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
}

// ---------- Garmin ----------

export type HealthData = Awaited<ReturnType<typeof fetchWhoop>>;

function garminHeaders(): Record<string, string> {
  const h: Record<string, string> = {};
  const key = getGarminKey();
  const token = getGarminToken();
  if (key) h['X-Garmin-Key'] = key;
  if (token) h['X-Garmin-Token'] = token;
  return h;
}

/** Check a pasted Garmin Personal API key with Garmin, and keep it if Garmin accepts it. */
export async function connectGarmin(key: string): Promise<void> {
  const r = await fetch('/api/garmin/connect', { method: 'POST', headers: { 'X-Garmin-Key': key } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `Garmin check failed (${r.status})`);
  setGarminKey(key);
  setGarminToken(body.token || null);
  setDeviceKind('garmin');
}

export async function fetchGarmin(start: string, today: string): Promise<HealthData> {
  if (!getGarminKey()) throw new NotConnected('Paste your Garmin Personal API key in Settings.');
  const r = await fetch(`/api/garmin/data?start=${encodeURIComponent(start)}&today=${encodeURIComponent(today)}`, { headers: garminHeaders() });
  const body = await r.json().catch(() => ({}));
  if (r.status === 401) throw new NotConnected(body.error || 'Garmin did not accept your key.');
  if (!r.ok) throw new Error(body.error || `Sync failed (${r.status})`);
  if (body.token) setGarminToken(body.token);
  // Garmin shares weight but not height, so the height typed in Settings completes it.
  const height = getHeightM();
  const weightKg = typeof body.weightKg === 'number' ? body.weightKg : null;
  return {
    sleeps: body.sleeps || [],
    workouts: body.workouts || [],
    body: height && weightKg ? { heightM: height, weightKg } : null,
    recoveryOk: 'recoveryOk' in body ? Boolean(body.recoveryOk) : undefined,
  };
}

// ---------- whichever device this phone uses ----------

export async function deviceStatus(): Promise<boolean> {
  return getDeviceKind() === 'garmin' ? Boolean(getGarminKey()) : whoopStatus();
}

export function fetchHealth(start: string, today: string): Promise<HealthData> {
  return getDeviceKind() === 'garmin' ? fetchGarmin(start, today) : fetchWhoop(start);
}

/** Forget the connection. The phone goes back to WHOOP as its default device. */
export async function disconnectDevice(): Promise<void> {
  if (getDeviceKind() === 'garmin') {
    setGarminKey(null);
    setDeviceKind('whoop');
    return;
  }
  await whoopLogout();
}
