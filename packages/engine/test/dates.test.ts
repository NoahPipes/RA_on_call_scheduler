import { describe, expect, it } from 'vitest';
import { addDays, dateRange, dayNumber, formatDate, fromDayNumber, isValidISODate, weekdayOf } from '../src/index.js';

describe('dates', () => {
  it('round-trips day numbers', () => {
    expect(fromDayNumber(dayNumber('2026-10-31'))).toBe('2026-10-31');
    expect(dayNumber('1970-01-02')).toBe(1);
  });
  it('handles month/year/leap boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(dateRange('2026-02-27', '2026-03-02')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
  });
  it('is not affected by DST (UTC math)', () => {
    expect(dayNumber('2026-11-02') - dayNumber('2026-10-31')).toBe(2);
    expect(dayNumber('2026-03-09') - dayNumber('2026-03-07')).toBe(2);
  });
  it('knows weekdays', () => {
    expect(weekdayOf('2026-08-24')).toBe(1); // Monday
    expect(weekdayOf('2026-10-31')).toBe(6); // Saturday
    expect(formatDate('2026-10-31')).toBe('Sat Oct 31');
  });
  it('rejects malformed dates', () => {
    expect(isValidISODate('2026-02-30')).toBe(false);
    expect(isValidISODate('10/31/2026')).toBe(false);
    expect(isValidISODate('2026-02-28')).toBe(true);
  });
});
