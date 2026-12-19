/**
 * Garmin backend, for players who use a Garmin watch instead of WHOOP.
 *
 * It uses Garmin's Personal API: each player creates their own Personal API key in Garmin Connect
 * (https://connect.garmin.com/app/settings/personalApiToken) and pastes it into Settings. The key stays
 * on the player's phone and is sent with each request; this server stores nothing and needs no secrets.
 *
 * Routes (one Vercel function handles all of them):
 *   POST /api/garmin/connect -> checks the key with Garmin and returns a first access token
 *   GET  /api/garmin/data    -> sleeps, workouts, Body Battery and weight since ?start=ISO-date
 *
 * Headers from the app:
 *   X-Garmin-Key    the player's Personal API key (required)
 *   X-Garmin-Token  an access token from an earlier answer, reused until it expires (optional)
 *
 * Garmin swaps a key for an access token that lasts about 24 hours, with no refresh token. When this
 * server mints a new one it returns it as `token`, and the app keeps it for next time.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';

const GARMIN_API = 'https://personal.connectapi.garmin.com';
const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';
/** Garmin's limit for one sleep request. */
const MAX_DAYS = 31;
/** Body Battery is read one day at a time, so only the most recent nights get it. */
const MAX_BODY_BATTERY_DAYS = 10;
const ACTIVITY_PAGE = 100;
const MAX_ACTIVITY_PAGES = 5;
const TIMEOUT_MS = 20_000;

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// ---------- small helpers ----------

function header(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name];
  return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

const isDate = (s: string | null | undefined): s is string => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)));

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Expiry (ms epoch) from a JWT's exp claim, or 0 if it can't be read. */
export function tokenExpiry(token: string | undefined): number {
  const payload = token?.split('.')[1];
  if (!payload) return 0;
  try {
    const exp = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).exp;
    return typeof exp === 'number' ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}

/**
 * Garmin times come as epoch milliseconds or as ISO text without a zone ("2026-12-18T06:41:00.0",
 * or "2026-12-18 06:41:00" for activities). Read either as ms, treating zone-less text as UTC.
 */
export function garminMs(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v !== 'string' || !v) return null;
  if (/^\d+$/.test(v)) return Number(v);
  let s = v.trim().replace(' ', 'T');
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(s)) s += 'Z';
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : ms;
}

/** "+01:00" style offset from a local and a UTC reading of the same moment. */
export function offsetFrom(localMs: number | null, gmtMs: number | null): string {
  if (localMs == null || gmtMs == null) return '+00:00';
  const minutes = Math.round((localMs - gmtMs) / 60_000 / 15) * 15;
  if (Math.abs(minutes) > 14 * 60) return '+00:00';
  const sign = minutes < 0 ? '-' : '+';
  const a = Math.abs(minutes);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

// ---------- Garmin calls ----------

async function exchangeKey(key: string): Promise<string> {
  let r: Response;
  try {
    r = await fetch(GARMIN_API + TOKEN_PATH, {
      method: 'POST',
      headers: { Accept: '*/*', Authorization: `ApiKey ${key}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new HttpError(502, 'Could not reach Garmin. Try again in a moment.');
  }
  const text = (await r.text()).trim();
  if (r.status === 400 || r.status === 401 || r.status === 403) {
    throw new HttpError(401, 'Garmin did not accept this key. It may be mistyped, revoked or expired: create a new one in Garmin Connect.');
  }
  if (!r.ok || !text) throw new HttpError(502, `Garmin key check failed (${r.status}).`);
  // The token comes back as the bare JWT, though accept a JSON wrapper too.
  if (text.startsWith('{')) {
    try {
      const j = JSON.parse(text);
      const t = j.access_token || j.accessToken || j.token;
      if (typeof t === 'string') return t;
    } catch {
      /* fall through */
    }
  }
  return text.replace(/^"|"$/g, '');
}

class Garmin {
  /** Set when this request minted a new token, so the app can keep it. */
  minted: string | null = null;

  constructor(
    private key: string,
    private token: string | null,
  ) {}

  private async currentToken(force: boolean): Promise<string> {
    if (!force && this.token && tokenExpiry(this.token) - Date.now() > 5 * 60_000) return this.token;
    this.token = await exchangeKey(this.key);
    this.minted = this.token;
    return this.token;
  }

  async get(path: string, query: Record<string, string | number> = {}): Promise<any> {
    const url = new URL(GARMIN_API + path);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
    let renewed = false;
    for (;;) {
      const token = await this.currentToken(false);
      let r: Response;
      try {
        r = await fetch(url, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      } catch {
        throw new HttpError(502, 'Could not reach Garmin. Try again in a moment.');
      }
      if (r.status === 401 && !renewed) {
        // A token can stop working before it expires: mint a new one once.
        renewed = true;
        this.token = null;
        await this.currentToken(true);
        continue;
      }
      if (r.status === 401 || r.status === 403) throw new HttpError(401, 'Garmin did not accept this key any more. Create a new one in Garmin Connect.');
      if (r.status === 429) throw new HttpError(429, 'Garmin asked us to slow down. Try again in a few minutes.');
      if (!r.ok) throw new HttpError(502, `Garmin ${path} error ${r.status}`);
      const text = await r.text();
      return text.trim() ? JSON.parse(text) : null;
    }
  }
}

// ---------- normalizing ----------

/** One Garmin night, in the same shape the WHOOP backend sends. Garmin keeps naps separately, so these are main sleeps. */
export function normalizeSleep(r: any, bodyBatteryByDate?: Map<string, number>) {
  const startGmt = garminMs(r.sleepStartTimestampGMT);
  const endGmt = garminMs(r.sleepEndTimestampGMT);
  if (startGmt == null || endGmt == null) return null;
  const score = r.sleepScores?.overall?.value;
  const performance = typeof score === 'number' ? score : null;
  return {
    id: `garmin-sleep-${r.id ?? r.calendarDate}`,
    start: new Date(startGmt).toISOString(),
    end: new Date(endGmt).toISOString(),
    tzOffset: offsetFrom(garminMs(r.sleepEndTimestampLocal), endGmt),
    nap: false,
    scored: performance !== null,
    performance,
    recovery: (r.calendarDate && bodyBatteryByDate?.get(r.calendarDate)) ?? null,
  };
}

/** One Garmin activity as a workout. Training Effect (0-5) stands in for WHOOP strain. */
export function normalizeActivity(a: any) {
  const startGmt = garminMs(a.startTimeGMT);
  const seconds = Number(a.duration ?? a.elapsedDuration ?? a.movingDuration);
  if (startGmt == null || !Number.isFinite(seconds) || seconds <= 0) return null;
  const te = a.aerobicTrainingEffect;
  return {
    id: `garmin-activity-${a.activityId}`,
    start: new Date(startGmt).toISOString(),
    end: new Date(startGmt + seconds * 1000).toISOString(),
    tzOffset: offsetFrom(garminMs(a.startTimeLocal), startGmt),
    sport: String(a.activityType?.typeKey || a.activityName || 'workout').replace(/_/g, ' '),
    strain: typeof te === 'number' && te > 0 ? Math.round(te * 10) / 10 : null,
  };
}

/** Latest weigh-in, in kg. Garmin documents kilograms, but some answers use grams. */
export function latestWeightKg(j: any): number | null {
  let best: { at: number; kg: number } | null = null;
  for (const day of j?.dailyWeightSummaries ?? []) {
    for (const m of [...(day.allWeightMetrics ?? []), day.latestWeight].filter(Boolean)) {
      const raw = Number(m.weight);
      if (!Number.isFinite(raw) || raw <= 0) continue;
      const kg = raw > 500 ? raw / 1000 : raw;
      const at = Number(m.timestampGMT ?? m.date ?? Date.parse(day.summaryDate ?? ''));
      if (!best || at > best.at) best = { at: Number.isFinite(at) ? at : 0, kg };
    }
  }
  return best ? Math.round(best.kg * 100) / 100 : null;
}

async function bodyBattery(g: Garmin, dates: string[]): Promise<Map<string, number> | null> {
  const out = new Map<string, number>();
  let failures = 0;
  // A few at a time, to be gentle with Garmin's request limits.
  for (let i = 0; i < dates.length; i += 3) {
    await Promise.all(
      dates.slice(i, i + 3).map(async (d) => {
        try {
          const j = await g.get('/usersummary-service/usersummary/daily', { calendarDate: d });
          const v = j?.bodyBatteryAtWakeTime ?? j?.bodyBatteryHighestValue;
          if (typeof v === 'number') out.set(d, v);
        } catch (e) {
          if (e instanceof HttpError && e.status === 401) throw e;
          failures++;
        }
      }),
    );
  }
  return failures && !out.size ? null : out;
}

async function activities(g: Garmin, startDate: string, endDate: string): Promise<any[]> {
  const out: any[] = [];
  for (let page = 0; page < MAX_ACTIVITY_PAGES; page++) {
    const list = await g.get('/activitylist-service/activities/search/activities', {
      startDate,
      endDate,
      start: page * ACTIVITY_PAGE,
      limit: ACTIVITY_PAGE,
    });
    if (!Array.isArray(list)) break;
    out.push(...list);
    if (list.length < ACTIVITY_PAGE) break;
  }
  return out;
}

async function weight(g: Garmin, endDate: string): Promise<number | null> {
  try {
    return latestWeightKg(await g.get(`/weight-service/weight/range/${addDays(endDate, -90)}/${endDate}`, { includeAll: 'true' }));
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) throw e;
    return null;
  }
}

// ---------- route handler ----------

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || '/', 'http://x');
  const action = url.pathname.split('/').filter(Boolean).pop();

  try {
    const key = header(req, 'x-garmin-key');
    if (!key || key.length < 20 || key.length > 2048 || /\s/.test(key)) {
      throw new HttpError(401, 'Paste your Garmin Personal API key in Settings first.');
    }
    const g = new Garmin(key, header(req, 'x-garmin-token') ?? null);

    if (action === 'connect') {
      if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
      const token = await exchangeKey(key);
      return send(res, 200, { ok: true, token });
    }

    if (action === 'data') {
      const todayParam = url.searchParams.get('today');
      const endDate = isDate(todayParam) ? todayParam : new Date().toISOString().slice(0, 10);
      const startParam = url.searchParams.get('start');
      const startMs = startParam && !Number.isNaN(Date.parse(startParam)) ? Date.parse(startParam) : Date.now() - 7 * 86400_000;
      // A day early, since a night is filed under the date you woke up.
      let startDate = new Date(startMs - 86400_000).toISOString().slice(0, 10);
      if (startDate < addDays(endDate, -(MAX_DAYS - 1))) startDate = addDays(endDate, -(MAX_DAYS - 1));
      if (startDate > endDate) startDate = endDate;

      const [sleepList, activityList, weightKg] = await Promise.all([
        g.get('/sleep-service/sleep/dailySleepSummariesByDate', { startDate, endDate }),
        activities(g, startDate, endDate),
        weight(g, endDate),
      ]);
      const nights: any[] = (Array.isArray(sleepList) ? sleepList : sleepList ? [sleepList] : []).filter((s) => s?.sleepStartTimestampGMT);
      const recentDates = [...new Set(nights.map((s) => String(s.calendarDate)).filter(isDate))].sort().slice(-MAX_BODY_BATTERY_DAYS);
      const battery = await bodyBattery(g, recentDates);

      return send(res, 200, {
        sleeps: nights.map((s) => normalizeSleep(s, battery ?? undefined)).filter(Boolean),
        recoveryOk: battery !== null,
        workouts: activityList.map(normalizeActivity).filter(Boolean),
        weightKg,
        ...(g.minted ? { token: g.minted } : {}),
      });
    }

    return send(res, 404, { error: 'Unknown action' });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    const message = e instanceof Error ? e.message : 'Unexpected error';
    return send(res, status, { error: message });
  }
}
