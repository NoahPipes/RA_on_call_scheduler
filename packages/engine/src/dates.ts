/** Timezone-safe calendar-date helpers. All math is done on UTC day numbers. */
import type { ISODate, Weekday } from './types.js';

const MS_PER_DAY = 86_400_000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since 1970-01-01 for an ISO date. Throws on malformed input. */
export function dayNumber(date: ISODate): number {
  const m = ISO_RE.exec(date);
  if (!m) throw new Error(`Invalid date "${date}" (expected YYYY-MM-DD)`);
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const back = new Date(ms);
  if (back.getUTCDate() !== Number(m[3])) throw new Error(`Invalid date "${date}"`);
  return Math.round(ms / MS_PER_DAY);
}

export function fromDayNumber(n: number): ISODate {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromDayNumber(dayNumber(date) + days);
}

export function weekdayOf(date: ISODate): Weekday {
  return new Date(dayNumber(date) * MS_PER_DAY).getUTCDay() as Weekday;
}

/** Inclusive range of dates. */
export function dateRange(start: ISODate, end: ISODate): ISODate[] {
  const a = dayNumber(start);
  const b = dayNumber(end);
  const out: ISODate[] = [];
  for (let d = a; d <= b; d++) out.push(fromDayNumber(d));
  return out;
}

export function isValidISODate(s: string): boolean {
  try {
    dayNumber(s);
    return true;
  } catch {
    return false;
  }
}

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "Thu Oct 31" — used in human-readable messages. */
export function formatDate(date: ISODate): string {
  const [, mm, dd] = date.split('-');
  return `${WEEKDAY_NAMES[weekdayOf(date)].slice(0, 3)} ${MONTHS[Number(mm) - 1]} ${Number(dd)}`;
}
