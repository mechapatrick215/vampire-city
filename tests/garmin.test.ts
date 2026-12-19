import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import handler, { garminMs, latestWeightKg, normalizeActivity, normalizeSleep, offsetFrom } from '../api/garmin/[action]';
import { setDevice } from '../src/engine/device';
import { colorFor, questLabel, questTarget } from '../src/engine/rules';

const KEY = 'test-personal-api-key-0123456789';

function call(url: string, headers: Record<string, string> = {}, method = 'GET') {
  const req = Object.assign(new EventEmitter(), { url, headers: { host: 'vampire-city.vercel.app', ...headers }, method }) as any;
  const out: { status: number; headers: Record<string, any>; body: string } = { status: 200, headers: {}, body: '' };
  const res = {
    set statusCode(v: number) {
      out.status = v;
    },
    setHeader: (k: string, v: any) => (out.headers[k.toLowerCase()] = v),
    end: (b?: string) => (out.body = b || ''),
  } as any;
  return handler(req, res).then(() => ({ ...out, json: JSON.parse(out.body || '{}') }));
}

/** A JWT-shaped token that expires in `seconds`. */
function jwt(seconds: number, tag = 'a') {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds, tag })).toString('base64url');
  return `eyJhbGciOiJub25lIn0.${payload}.sig`;
}

const SLEEP = {
  id: 987,
  calendarDate: '2026-12-18',
  sleepStartTimestampGMT: Date.parse('2026-12-17T22:00:00Z'),
  sleepEndTimestampGMT: Date.parse('2026-12-18T06:00:00Z'),
  // Local time as Garmin writes it: the wall-clock time, zone-less.
  sleepStartTimestampLocal: '2026-12-17T17:00:00.0',
  sleepEndTimestampLocal: '2026-12-18T01:00:00.0',
  sleepScores: { overall: { value: 82, qualifierKey: 'GOOD' } },
};

const ACTIVITY = {
  activityId: 555,
  activityName: 'Morning Run',
  startTimeGMT: '2026-12-18 12:00:00',
  startTimeLocal: '2026-12-18 07:00:00',
  duration: 2700,
  activityType: { typeKey: 'trail_running' },
  aerobicTrainingEffect: 3.4,
};

describe('Garmin backend', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for a key before calling Garmin', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const r = await call('/api/garmin/data');
    expect(r.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('checks a key on connect and reports a rejected one plainly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: any, init?: any) => {
        expect(String(input)).toBe('https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token');
        expect(init.method).toBe('POST');
        return init.headers.Authorization === `ApiKey ${KEY}` ? new Response(jwt(86400)) : new Response('nope', { status: 401 });
      }),
    );
    const ok = await call('/api/garmin/connect', { 'x-garmin-key': KEY }, 'POST');
    expect(ok.status).toBe(200);
    expect(ok.json.token.split('.')).toHaveLength(3);
    const bad = await call('/api/garmin/connect', { 'x-garmin-key': 'x'.repeat(30) }, 'POST');
    expect(bad.status).toBe(401);
    expect(bad.json.error).toContain('did not accept');
  });

  it('fetches nights, workouts, Body Battery and weight, minting a token when the old one has expired', async () => {
    const seen: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: any, init?: any) => {
        const url = new URL(String(input));
        seen.push(url.pathname);
        if (url.pathname.endsWith('/personal-api-key/token')) return new Response(jwt(86400, 'fresh'));
        expect(init.headers.Authorization).toBe(`Bearer ${jwt(86400, 'fresh')}`);
        if (url.pathname === '/sleep-service/sleep/dailySleepSummariesByDate') {
          expect(url.searchParams.get('endDate')).toBe('2026-12-18');
          return Response.json([SLEEP]);
        }
        if (url.pathname === '/activitylist-service/activities/search/activities') return Response.json([ACTIVITY]);
        if (url.pathname === '/usersummary-service/usersummary/daily') {
          expect(url.searchParams.get('calendarDate')).toBe('2026-12-18');
          return Response.json({ bodyBatteryAtWakeTime: 74, bodyBatteryHighestValue: 80 });
        }
        if (url.pathname.startsWith('/weight-service/weight/range/')) {
          return Response.json({ dailyWeightSummaries: [{ summaryDate: '2026-12-10', allWeightMetrics: [{ weight: 90.5, timestampGMT: 1765360000000 }] }] });
        }
        return new Response('', { status: 404 });
      }),
    );
    const r = await call('/api/garmin/data?start=2026-12-15T00:00:00.000Z&today=2026-12-18', {
      'x-garmin-key': KEY,
      'x-garmin-token': jwt(-10, 'stale'),
    });
    expect(r.status).toBe(200);
    expect(seen[0]).toContain('/token');
    expect(r.json.token).toBe(jwt(86400, 'fresh'));
    expect(r.json.sleeps).toEqual([
      {
        id: 'garmin-sleep-987',
        start: '2026-12-17T22:00:00.000Z',
        end: '2026-12-18T06:00:00.000Z',
        tzOffset: '-05:00',
        nap: false,
        scored: true,
        performance: 82,
        recovery: 74,
      },
    ]);
    expect(r.json.recoveryOk).toBe(true);
    expect(r.json.workouts).toEqual([
      { id: 'garmin-activity-555', start: '2026-12-18T12:00:00.000Z', end: '2026-12-18T12:45:00.000Z', tzOffset: '-05:00', sport: 'trail running', strain: 3.4 },
    ]);
    expect(r.json.weightKg).toBe(90.5);
  });

  it('reuses a token that is still good', async () => {
    const good = jwt(3600, 'good');
    const fetchMock = vi.fn(async (input: any, init?: any) => {
      const url = new URL(String(input));
      expect(url.pathname).not.toContain('/token');
      expect(init.headers.Authorization).toBe(`Bearer ${good}`);
      return url.pathname.includes('weight') ? Response.json({}) : Response.json([]);
    });
    vi.stubGlobal('fetch', fetchMock);
    const r = await call('/api/garmin/data?today=2026-12-18', { 'x-garmin-key': KEY, 'x-garmin-token': good });
    expect(r.status).toBe(200);
    expect(r.json.token).toBeUndefined();
    expect(r.json.sleeps).toEqual([]);
  });
});

describe('Garmin data shapes', () => {
  it('reads Garmin times as epoch ms or zone-less UTC text', () => {
    expect(garminMs(1766037600000)).toBe(1766037600000);
    expect(garminMs('1766037600000')).toBe(1766037600000);
    expect(garminMs('2026-12-18T06:00:00.0')).toBe(Date.parse('2026-12-18T06:00:00Z'));
    expect(garminMs('2026-12-18 06:00:00')).toBe(Date.parse('2026-12-18T06:00:00Z'));
    expect(garminMs(null)).toBeNull();
    expect(offsetFrom(Date.parse('2026-12-18T07:30:00Z'), Date.parse('2026-12-18T02:00:00Z'))).toBe('+05:30');
  });

  it('leaves an unscored night unscored, and skips activities with no duration', () => {
    const night = normalizeSleep({ ...SLEEP, sleepScores: {} });
    expect(night?.scored).toBe(false);
    expect(night?.performance).toBeNull();
    expect(normalizeActivity({ ...ACTIVITY, duration: 0 })).toBeNull();
    expect(normalizeActivity({ ...ACTIVITY, aerobicTrainingEffect: undefined })?.strain).toBeNull();
  });

  it('takes the latest weigh-in and copes with grams', () => {
    expect(
      latestWeightKg({
        dailyWeightSummaries: [
          { allWeightMetrics: [{ weight: 91000, timestampGMT: 2 }] },
          { allWeightMetrics: [{ weight: 92.2, timestampGMT: 1 }] },
        ],
      }),
    ).toBe(91);
    expect(latestWeightKg({})).toBeNull();
  });
});

describe('Garmin rules', () => {
  afterEach(() => setDevice('whoop'));

  it('colours nights by Garmin sleep score and asks for Training Effect', () => {
    setDevice('garmin');
    expect(colorFor(80)).toBe('green');
    expect(colorFor(79)).toBe('amber');
    expect(colorFor(60)).toBe('amber');
    expect(colorFor(59)).toBe('red');
    expect(questTarget('strain', 1)).toBe(3.5);
    expect(questLabel('strain', 3.5)).toBe('3 workouts of 3.5+ Training Effect');
    expect(questLabel('recovery', 4)).toBe('Green Garmin Body Battery on waking (70+) on 4 of 7 mornings');
  });

  it('keeps the WHOOP numbers for WHOOP players', () => {
    setDevice('whoop');
    expect(colorFor(85)).toBe('green');
    expect(colorFor(84)).toBe('amber');
    expect(questLabel('strain', 11)).toBe('3 workouts of 11+ strain');
    expect(questLabel('recovery', 4)).toBe('Green WHOOP recovery (67%+) on 4 of 7 mornings');
  });
});
