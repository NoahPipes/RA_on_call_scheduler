import { describe, expect, it } from 'vitest';
import { buildIcs } from '@/lib/export/ics';
import { isValidTimeZone, parseShiftHours, shiftInstants, zonedToUtc } from '@/lib/schedule/hours';

const CT = 'America/Chicago';
const iso = (d: Date) => d.toISOString().replace('.000Z', 'Z');
const hours = (s: { start: Date; end: Date }) => (s.end.getTime() - s.start.getTime()) / 3_600_000;

describe('reading shift hours', () => {
  it('understands the usual ways of writing them', () => {
    const a = { start: { h: 20, m: 0 }, end: { h: 8, m: 0 }, overnight: true };
    for (const t of ['8pm–8am', '8pm - 8am', '8 PM to 8 AM', '8p-8a', '20:00–08:00', '8:00pm—8:00am', '8pm-8am']) expect(parseShiftHours(t), t).toEqual(a);
    expect(parseShiftHours('5pm–8am')).toEqual({ start: { h: 17, m: 0 }, end: { h: 8, m: 0 }, overnight: true });
    expect(parseShiftHours('8:30pm–7:45am')).toEqual({ start: { h: 20, m: 30 }, end: { h: 7, m: 45 }, overnight: true });
    expect(parseShiftHours('12am–6am')).toEqual({ start: { h: 0, m: 0 }, end: { h: 6, m: 0 }, overnight: false });
    expect(parseShiftHours('noon–midnight')).toMatchObject({ start: { h: 12, m: 0 }, end: { h: 0, m: 0 }, overnight: true });
  });
  it('rejects things it cannot read', () => {
    for (const t of ['', 'overnight', '8pm', '8pm–', '13pm–8am', '8pm–8pm', '25:00–08:00', '8pm–8am–9am']) expect(parseShiftHours(t), t).toBeNull();
  });
  it('knows valid time zones', () => {
    expect(isValidTimeZone(CT)).toBe(true);
    expect(isValidTimeZone('Mars/Phobos')).toBe(false);
  });
});

describe('shift times in Central time, including daylight saving', () => {
  const usual = parseShiftHours('8pm–8am')!;
  const finals = parseShiftHours('5pm–8am')!;

  it('summer (CDT, UTC−5) and winter (CST, UTC−6)', () => {
    expect(iso(zonedToUtc('2026-09-02', { h: 20, m: 0 }, CT))).toBe('2026-09-03T01:00:00Z');
    expect(iso(zonedToUtc('2027-01-20', { h: 20, m: 0 }, CT))).toBe('2027-01-21T02:00:00Z');
    const s = shiftInstants('2026-09-02', usual, CT);
    expect([iso(s.start), iso(s.end)]).toEqual(['2026-09-03T01:00:00Z', '2026-09-03T13:00:00Z']);
    expect(hours(s)).toBe(12);
  });
  it('finals week is 5pm to 8am (15 hours)', () => {
    const s = shiftInstants('2026-12-14', finals, CT);
    expect([iso(s.start), iso(s.end)]).toEqual(['2026-12-14T23:00:00Z', '2026-12-15T14:00:00Z']);
    expect(hours(s)).toBe(15);
  });
  it('the night clocks go back (Oct 31 → Nov 1, 2026) really lasts 13 hours; the night they spring forward, 11', () => {
    expect(hours(shiftInstants('2026-10-31', usual, CT))).toBe(13);
    const spring = shiftInstants('2027-03-13', usual, CT);
    expect(hours(spring)).toBe(11);
    expect(iso(spring.start)).toBe('2027-03-14T02:00:00Z'); // 8pm CST
    expect(iso(spring.end)).toBe('2027-03-14T13:00:00Z'); // 8am CDT
  });
  it('a daytime shift stays on one day', () => {
    const day = shiftInstants('2026-09-02', parseShiftHours('9am–5pm')!, CT);
    expect(hours(day)).toBe(8);
  });
  it('other zones work too (Eastern)', () => {
    expect(iso(zonedToUtc('2026-09-02', { h: 20, m: 0 }, 'America/New_York'))).toBe('2026-09-03T00:00:00Z');
  });
  it('end to end: the .ics for a normal night and a finals night', () => {
    const ics = buildIcs({
      calendarName: 'Fall', uidPrefix: 'u', timeZone: CT, stamp: new Date('2026-08-01T00:00:00Z'),
      events: [
        { date: '2026-12-11', summary: 'RA on call (night)', ...shiftInstants('2026-12-11', usual, CT) },
        { date: '2026-12-15', summary: 'RA on call (finals week, 5pm–8am)', ...shiftInstants('2026-12-15', finals, CT) },
      ],
    });
    expect(ics).toContain('DTSTART:20261212T020000Z\r\nDTEND:20261212T140000Z'); // 8pm → 8am CST
    expect(ics).toContain('DTSTART:20261215T230000Z\r\nDTEND:20261216T140000Z'); // 5pm → 8am CST
  });
});
