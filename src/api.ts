import type { BodyRecord, SleepRecord, WorkoutRecord } from './engine/types';
import { getSessionKey, setSessionKey } from './storage';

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
