/**
 * The whole backend: WHOOP sign-in, token refresh and data fetching.
 *
 * Routes (one Vercel function handles all of them):
 *   GET  /api/whoop/login     -> sends you to WHOOP to approve access
 *   GET  /api/whoop/callback  -> WHOOP sends you back here (also /callback, for localhost)
 *   GET  /api/whoop/data      -> sleeps and workouts since ?start=ISO-date, plus height and weight
 *   GET  /api/whoop/status    -> is the app connected?
 *   POST /api/whoop/logout    -> forget the connection
 *
 * Secrets: WHOOP_CLIENT_ID and WHOOP_CLIENT_SECRET come from environment variables only
 * (Vercel project settings, or a local .env file that git ignores). They never reach the browser.
 *
 * Tokens are kept in an encrypted, signed blob (AES-256-GCM). The blob lives in an httpOnly
 * cookie and, because an iPhone home-screen app may not share cookies with the sign-in window,
 * the app can also hold a copy and send it in the X-VC-Session header. Without the server's key
 * the blob is unreadable.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const WHOOP_AUTH = 'https://api.prod.whoop.com/oauth/oauth2/auth';
const WHOOP_TOKEN = 'https://api.prod.whoop.com/oauth/oauth2/token';
const WHOOP_API = 'https://api.prod.whoop.com/developer';
// Must be scopes ticked on the WHOOP developer app, or WHOOP answers "invalid_scope".
// "offline" is not a checkbox there; it asks for a refresh token so you stay signed in.
const SCOPES = 'offline read:sleep read:workout read:recovery read:body_measurement';
const COOKIE = 'vc_session';
const MAX_PAGES = 12;

interface Session {
  access_token: string;
  refresh_token?: string;
  expires_at: number; // ms epoch
}

// ---------- small helpers ----------

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new HttpError(500, `Missing setting ${name}. Add it to your .env file or Vercel environment variables.`);
  return v;
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function key(): Buffer {
  const material = process.env.SESSION_SECRET || 'vc-session:' + env('WHOOP_CLIENT_SECRET');
  return createHash('sha256').update(material).digest();
}

const b64u = (b: Buffer) => b.toString('base64url');

function seal(s: Session): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(JSON.stringify(s), 'utf8'), c.final()]);
  return b64u(Buffer.concat([iv, c.getAuthTag(), ct]));
}

function unseal(blob: string | undefined | null): Session | null {
  if (!blob) return null;
  try {
    const raw = Buffer.from(blob, 'base64url');
    const d = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    const pt = Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
    return JSON.parse(pt) as Session;
  } catch {
    return null;
  }
}

/** OAuth "state": signed timestamp, so no server storage or cookie is needed to check it. */
function makeState(): string {
  const body = `${Date.now()}.${randomBytes(8).toString('hex')}`;
  const sig = createHmac('sha256', key()).update(body).digest('base64url').slice(0, 22);
  return `${body}.${sig}`;
}

function checkState(state: string | null): boolean {
  if (!state) return false;
  const i = state.lastIndexOf('.');
  if (i < 0) return false;
  const body = state.slice(0, i);
  const sig = Buffer.from(state.slice(i + 1));
  const want = Buffer.from(createHmac('sha256', key()).update(body).digest('base64url').slice(0, 22));
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) return false;
  const ts = Number(body.split('.')[0]);
  return Date.now() - ts < 15 * 60 * 1000;
}

function hostOf(req: IncomingMessage): string {
  return String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000');
}

function isLocal(req: IncomingMessage): boolean {
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(hostOf(req));
}

function redirectUri(req: IncomingMessage): string {
  if (process.env.WHOOP_REDIRECT_URI) return process.env.WHOOP_REDIRECT_URI;
  return isLocal(req) ? `http://${hostOf(req)}/callback` : `https://${hostOf(req)}/api/whoop/callback`;
}

function readCookie(req: IncomingMessage, name: string): string | null {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

function sessionCookie(req: IncomingMessage, value: string, maxAge: number): string {
  const secure = isLocal(req) ? '' : '; Secure';
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string | string[]> = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

function redirect(res: ServerResponse, location: string, headers: Record<string, string | string[]> = {}) {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end();
}

// ---------- WHOOP calls ----------

async function tokenRequest(params: Record<string, string>): Promise<Session> {
  const r = await fetch(WHOOP_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env('WHOOP_CLIENT_ID'),
      client_secret: env('WHOOP_CLIENT_SECRET'),
      ...params,
    }),
  });
  const text = await r.text();
  if (!r.ok) throw new HttpError(r.status === 400 || r.status === 401 ? 401 : 502, `WHOOP token error ${r.status}: ${text.slice(0, 200)}`);
  const j = JSON.parse(text);
  return {
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at: Date.now() + (Number.isFinite(Number(j.expires_in)) ? Number(j.expires_in) : 3600) * 1000 - 60_000,
  };
}

async function freshSession(s: Session): Promise<{ session: Session; refreshed: boolean }> {
  if (Date.now() < s.expires_at) return { session: s, refreshed: false };
  if (!s.refresh_token) throw new HttpError(401, 'WHOOP sign-in expired. Please connect again.');
  const next = await tokenRequest({ grant_type: 'refresh_token', refresh_token: s.refresh_token, scope: 'offline' });
  if (!next.refresh_token) next.refresh_token = s.refresh_token;
  return { session: next, refreshed: true };
}

async function whoopGet(session: Session, path: string, query: Record<string, string>) {
  const url = new URL(WHOOP_API + path);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const r = await fetch(url, { headers: { Authorization: `Bearer ${session.access_token}` } });
  if (r.status === 401) throw new HttpError(401, 'WHOOP rejected the sign-in. Please connect again.');
  if (!r.ok) throw new HttpError(502, `WHOOP ${path} error ${r.status}`);
  return r.json();
}

async function collect(session: Session, path: string, start: string): Promise<any[]> {
  const out: any[] = [];
  let next: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const q: Record<string, string> = { start, limit: '25' };
    if (next) q.nextToken = next;
    const j: any = await whoopGet(session, path, q);
    out.push(...(j.records || []));
    next = j.next_token || undefined;
    if (!next) break;
  }
  return out;
}

function normalizeSleep(r: any, recoveryBySleep?: Map<string, number>) {
  return {
    id: String(r.id),
    start: r.start,
    end: r.end,
    tzOffset: r.timezone_offset || '+00:00',
    nap: Boolean(r.nap),
    scored: r.score_state === 'SCORED',
    performance: r.score?.sleep_performance_percentage ?? null,
    recovery: recoveryBySleep?.get(String(r.id)) ?? null,
  };
}

/**
 * Scored WHOOP recoveries by the sleep they follow. Null if WHOOP won't share them,
 * for example when the sign-in was made before the app asked for read:recovery.
 */
async function recoveries(session: Session, start: string): Promise<Map<string, number> | null> {
  try {
    const records = await collect(session, '/v2/recovery', start);
    const out = new Map<string, number>();
    for (const r of records) {
      if (r.score_state === 'SCORED' && typeof r.score?.recovery_score === 'number' && r.sleep_id) out.set(String(r.sleep_id), r.score.recovery_score);
    }
    return out;
  } catch {
    return null;
  }
}

function normalizeWorkout(r: any) {
  return {
    id: String(r.id),
    start: r.start,
    end: r.end,
    tzOffset: r.timezone_offset || '+00:00',
    sport: r.sport_name || 'workout',
    strain: typeof r.score?.strain === 'number' ? r.score.strain : null,
  };
}

/**
 * Height and weight as last entered in the WHOOP app. Null if WHOOP won't share them,
 * for example when the sign-in was made before the app asked for read:body_measurement.
 */
async function body(session: Session) {
  try {
    const j: any = await whoopGet(session, '/v2/user/measurement/body', {});
    if (typeof j?.height_meter !== 'number' || typeof j?.weight_kilogram !== 'number') return null;
    return { heightM: j.height_meter, weightKg: j.weight_kilogram };
  } catch {
    return null;
  }
}

// ---------- route handler ----------

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || '/', 'http://x');
  const action = url.pathname === '/callback' ? 'callback' : url.pathname.split('/').filter(Boolean).pop();

  try {
    if (action === 'login') {
      const auth = new URL(WHOOP_AUTH);
      auth.searchParams.set('response_type', 'code');
      auth.searchParams.set('client_id', env('WHOOP_CLIENT_ID'));
      auth.searchParams.set('redirect_uri', redirectUri(req));
      auth.searchParams.set('scope', SCOPES);
      auth.searchParams.set('state', makeState());
      return redirect(res, auth.toString());
    }

    if (action === 'callback') {
      const err = url.searchParams.get('error');
      if (err) return redirect(res, `/#whoop_error=${encodeURIComponent(err)}`);
      if (!checkState(url.searchParams.get('state'))) return redirect(res, '/#whoop_error=state');
      const code = url.searchParams.get('code');
      if (!code) return redirect(res, '/#whoop_error=no_code');
      const session = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(req) });
      const blob = seal(session);
      return redirect(res, `/#vcsession=${blob}`, { 'Set-Cookie': sessionCookie(req, blob, 60 * 60 * 24 * 365) });
    }

    const headerBlob = req.headers['x-vc-session'];
    const blob = (Array.isArray(headerBlob) ? headerBlob[0] : headerBlob) || readCookie(req, COOKIE);

    if (action === 'logout') {
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    }

    const stored = unseal(blob);
    if (action === 'status') {
      return send(res, 200, { connected: Boolean(stored) });
    }

    if (action === 'data') {
      if (!stored) throw new HttpError(401, 'Not connected to WHOOP yet.');
      const { session, refreshed } = await freshSession(stored);
      const startParam = url.searchParams.get('start');
      const start = startParam && !Number.isNaN(Date.parse(startParam))
        ? new Date(startParam).toISOString()
        : new Date(Date.now() - 7 * 86400_000).toISOString();
      const [sleeps, workouts, measurement, recovery] = await Promise.all([
        collect(session, '/v2/activity/sleep', start),
        collect(session, '/v2/activity/workout', start),
        body(session),
        recoveries(session, start),
      ]);
      const out: Record<string, unknown> = {
        sleeps: sleeps.map((r) => normalizeSleep(r, recovery ?? undefined)),
        recoveryOk: recovery !== null,
        workouts: workouts.map(normalizeWorkout),
        body: measurement,
      };
      const headers: Record<string, string> = {};
      if (refreshed) {
        const nextBlob = seal(session);
        out.session = nextBlob;
        headers['Set-Cookie'] = sessionCookie(req, nextBlob, 60 * 60 * 24 * 365);
      }
      return send(res, 200, out, headers);
    }

    return send(res, 404, { error: 'Unknown action' });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    const message = e instanceof Error ? e.message : 'Unexpected error';
    if (action === 'callback') return redirect(res, `/#whoop_error=${encodeURIComponent(message.slice(0, 160))}`);
    return send(res, status, { error: message });
  }
}
