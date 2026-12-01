import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import handler from '../api/whoop/[action]';

/** Minimal stand-ins for Node's request/response, enough for the handler. */
function call(url: string, headers: Record<string, string> = {}) {
  const req = Object.assign(new EventEmitter(), { url, headers: { host: 'vampire-city.vercel.app', ...headers }, method: 'GET' }) as any;
  const out: { status: number; headers: Record<string, any>; body: string } = { status: 200, headers: {}, body: '' };
  const res = {
    set statusCode(v: number) {
      out.status = v;
    },
    setHeader: (k: string, v: any) => (out.headers[k.toLowerCase()] = v),
    end: (b?: string) => (out.body = b || ''),
  } as any;
  return handler(req, res).then(() => out);
}

describe('WHOOP backend', () => {
  beforeEach(() => {
    process.env.WHOOP_CLIENT_ID = 'test-client';
    process.env.WHOOP_CLIENT_SECRET = 'test-secret';
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends you to WHOOP with the right redirect and scopes', async () => {
    const r = await call('/api/whoop/login');
    expect(r.status).toBe(302);
    const loc = new URL(r.headers.location);
    expect(loc.origin + loc.pathname).toBe('https://api.prod.whoop.com/oauth/oauth2/auth');
    expect(loc.searchParams.get('redirect_uri')).toBe('https://vampire-city.vercel.app/api/whoop/callback');
    expect(loc.searchParams.get('scope')).toBe('offline read:sleep read:workout read:recovery read:body_measurement');
    expect(loc.searchParams.get('state')!.length).toBeGreaterThan(8);
    expect(r.headers.location).not.toContain('test-secret');
  });

  it('uses the localhost redirect on a PC', async () => {
    const r = await call('/api/whoop/login', { host: 'localhost:3000' });
    expect(new URL(r.headers.location).searchParams.get('redirect_uri')).toBe('http://localhost:3000/callback');
  });

  it('rejects a callback with a forged state', async () => {
    const r = await call('/callback?code=abc&state=123.456.bad');
    expect(r.headers.location).toBe('/#whoop_error=state');
  });

  it('completes sign-in, then fetches and refreshes data', async () => {
    const login = await call('/api/whoop/login');
    const state = new URL(login.headers.location).searchParams.get('state')!;
    let tokenCalls = 0;
    const fetchMock = vi.fn(async (input: any, init?: any) => {
      const url = String(input);
      if (url.includes('/oauth2/token')) {
        tokenCalls++;
        const body = new URLSearchParams(init.body);
        expect(body.get('client_secret')).toBe('test-secret');
        // first a token that is already expired, so the data call has to refresh it
        return new Response(JSON.stringify({ access_token: `at${tokenCalls}`, refresh_token: `rt${tokenCalls}`, expires_in: tokenCalls === 1 ? 0 : 3600 }));
      }
      if (url.includes('/v2/activity/sleep')) {
        expect(init.headers.Authorization).toBe('Bearer at2');
        return new Response(
          JSON.stringify({
            records: [{ id: 's1', start: '2026-11-27T04:00:00Z', end: '2026-11-27T12:00:00Z', timezone_offset: '-05:00', nap: false, score_state: 'SCORED', score: { sleep_performance_percentage: 91 } }],
            next_token: null,
          }),
        );
      }
      if (url.includes('/v2/activity/workout')) {
        return new Response(JSON.stringify({ records: [{ id: 'w1', start: '2026-11-27T17:00:00Z', end: '2026-11-27T17:40:00Z', timezone_offset: '-05:00', sport_name: 'running' }] }));
      }
      throw new Error('unexpected ' + url);
    });
    vi.stubGlobal('fetch', fetchMock);

    const cb = await call(`/api/whoop/callback?code=thecode&state=${encodeURIComponent(state)}`);
    expect(cb.status).toBe(302);
    expect(cb.headers.location).toMatch(/^\/#vcsession=/);
    expect(cb.headers['set-cookie']).toContain('HttpOnly');
    const key = cb.headers.location.split('=')[1];
    expect(key).not.toContain('at1');

    const data = await call('/api/whoop/data?start=2026-11-20T00:00:00Z', { 'x-vc-session': key });
    expect(data.status).toBe(200);
    const body = JSON.parse(data.body);
    expect(body.sleeps[0]).toMatchObject({ id: 's1', performance: 91, nap: false, scored: true, tzOffset: '-05:00' });
    expect(body.workouts[0]).toMatchObject({ id: 'w1', sport: 'running' });
    expect(typeof body.session).toBe('string'); // refreshed key handed back to the app
    expect(tokenCalls).toBe(2);
  });

  it('says not connected without a key', async () => {
    const r = await call('/api/whoop/data');
    expect(r.status).toBe(401);
    const s = await call('/api/whoop/status');
    expect(JSON.parse(s.body).connected).toBe(false);
  });
});
