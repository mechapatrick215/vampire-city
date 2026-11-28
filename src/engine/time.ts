/** Dates are handled as local calendar days in "YYYY-MM-DD" form. Day of week: 0 = Sunday ... 6 = Saturday. */

export function offsetMinutes(tz: string | undefined): number {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(tz || '');
  if (!m) return 0;
  const v = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === '-' ? -v : v;
}

/** Local calendar date of an instant, given WHOOP's timezone offset like "-05:00". */
export function localDate(iso: string, tz: string | undefined): string {
  const t = Date.parse(iso) + offsetMinutes(tz) * 60_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** The device's local calendar date. */
export function deviceDate(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dayOfWeek(ymd: string): number {
  return new Date(ymd + 'T12:00:00Z').getUTCDay();
}

export function addDays(ymd: string, n: number): string {
  const t = Date.parse(ymd + 'T12:00:00Z') + n * 86400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Monday of the week (Mon..Sun) that contains this date. */
export function mondayOf(ymd: string): string {
  const dow = dayOfWeek(ymd);
  return addDays(ymd, dow === 0 ? -6 : 1 - dow);
}

/** The quest week a date belongs to: Mon-Sat is this week's Monday, Sunday looks ahead to tomorrow. */
export function questWeekFor(ymd: string): string {
  return dayOfWeek(ymd) === 0 ? addDays(ymd, 1) : mondayOf(ymd);
}

export function isEarningDay(ymd: string): boolean {
  return dayOfWeek(ymd) !== 0;
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function prettyDate(ymd: string): string {
  const d = new Date(ymd + 'T12:00:00Z');
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}
