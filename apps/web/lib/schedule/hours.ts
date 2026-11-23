/**
 * Shift hours are free text on the term settings ("8pm–8am", "5pm – 8am", "20:00-08:00").
 * This turns them into real times for calendar files, and works out the real
 * instant a wall-clock time falls on in a time zone (including daylight saving).
 * Pure: no environment access.
 */
import { addDays } from '@ra/engine';

export type ClockTime = { h: number; m: number };
export type ShiftWindow = {
  start: ClockTime;
  end: ClockTime;
  /** The shift ends the next morning (end is not after start). */
  overnight: boolean;
};

export const DEFAULT_SHIFT_HOURS = '8pm–8am';
export const DEFAULT_FINALS_SHIFT_HOURS = '5pm–8am';
export const DEFAULT_TIME_ZONE = 'America/Chicago';

function parseClock(raw: string): ClockTime | null {
  const t = raw.trim().toLowerCase().replace(/\./g, '');
  if (t === 'noon') return { h: 12, m: 0 };
  if (t === 'midnight') return { h: 0, m: 0 };
  const ampm = /^(\d{1,2})(?::(\d{2}))?\s*(a|p)m?$/.exec(t);
  if (ampm) {
    const hour = Number(ampm[1]);
    const m = Number(ampm[2] ?? 0);
    if (hour < 1 || hour > 12 || m > 59) return null;
    return { h: (hour % 12) + (ampm[3] === 'p' ? 12 : 0), m };
  }
  const h24 = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (h24) {
    const h = Number(h24[1]);
    const m = Number(h24[2]);
    return h <= 23 && m <= 59 ? { h, m } : null;
  }
  return null;
}

/** "8pm–8am" → { start 20:00, end 08:00, overnight }. Null if it can't be read. */
export function parseShiftHours(text: string): ShiftWindow | null {
  const parts = text.split(/\s*(?:–|—|-|\bto\b)\s*/i);
  if (parts.length !== 2) return null;
  const start = parseClock(parts[0]!);
  const end = parseClock(parts[1]!);
  if (!start || !end) return null;
  const startMin = start.h * 60 + start.m;
  const endMin = end.h * 60 + end.m;
  if (startMin === endMin) return null;
  return { start, end, overnight: endMin <= startMin };
}

/** True if `tz` is a time zone name this runtime knows. */
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function offsetMs(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - utcMs;
}

/** The instant when the clock in `tz` reads `time` on calendar date `date` (YYYY-MM-DD). */
export function zonedToUtc(date: string, time: ClockTime, tz: string): Date {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const wall = Date.UTC(y, mo - 1, d, time.h, time.m);
  let utc = wall - offsetMs(wall, tz);
  utc = wall - offsetMs(utc, tz); // second pass settles the daylight-saving edge
  return new Date(utc);
}

/** Start and end instants of the shift that starts on `date`. */
export function shiftInstants(date: string, window: ShiftWindow, tz: string): { start: Date; end: Date } {
  const start = zonedToUtc(date, window.start, tz);
  const end = zonedToUtc(window.overnight ? addDays(date, 1) : date, window.end, tz);
  return { start, end };
}
