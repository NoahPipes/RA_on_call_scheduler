import { describe, expect, it } from 'vitest';
import {
  ACADEMIC_PRESETS,
  breakOn,
  buildNights,
  checkRanges,
  defaultTermSettings,
  findPreset,
  generate,
  preflight,
  validate,
  weekdayOf,
} from '../src/index';
import { makeInput } from './fixtures';

describe('academic breaks, finals week, and double nights', () => {
  const base = defaultTermSettings('2026-08-24', '2026-12-18');

  it('breaks are not scheduled, and an override can force one night back in', () => {
    const term = { ...base, breaks: [{ name: 'Thanksgiving recess', start: '2026-11-21', end: '2026-11-28' }] };
    const nights = buildNights(term);
    expect(nights).toHaveLength(117 - 8);
    expect(nights.some((n) => n.date >= '2026-11-21' && n.date <= '2026-11-28')).toBe(false);
    expect(nights.some((n) => n.date === '2026-11-29')).toBe(true);
    const forced = buildNights(term, [{ date: '2026-11-25', required: 1 }]);
    expect(forced.find((n) => n.date === '2026-11-25')).toBeDefined();
    expect(breakOn(term, '2026-11-24')?.name).toBe('Thanksgiving recess');
    expect(breakOn(term, '2026-11-29')).toBeUndefined();
  });

  it('finals-week nights are flagged, others are not', () => {
    const nights = buildNights({ ...base, finalsRanges: [{ name: 'Finals week', start: '2026-12-14', end: '2026-12-18' }] });
    expect(nights.filter((n) => n.finals).map((n) => n.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
    expect(nights.find((n) => n.date === '2026-12-13')!.finals).toBeUndefined();
  });

  it('defaults: shift hours are settings, not constants', () => {
    expect(base.shiftHours).toBe('8pm–8am');
    expect(base.finalsShiftHours).toBe('5pm–8am');
    expect(base.breaks).toEqual([]);
    expect(base.finalsRanges).toEqual([]);
  });

  it('the Mizzou presets match the registrar calendar', () => {
    const fall = findPreset('mizzou-fall-2026')!;
    expect([fall.start, fall.end]).toEqual(['2026-08-24', '2026-12-18']);
    expect(weekdayOf(fall.start)).toBe(1); // classwork begins Monday
    expect(weekdayOf('2026-11-21')).toBe(6); // recess begins Saturday
    expect(weekdayOf(fall.finalsRanges[0]!.start)).toBe(1); // finals begin Monday Dec 14
    const spring = findPreset('mizzou-spring-2027')!;
    expect(weekdayOf(spring.start)).toBe(2); // classwork begins Tuesday Jan 19
    expect(spring.breaks[0]).toMatchObject({ start: '2027-03-27', end: '2027-04-03' });
    expect(spring.finalsRanges[0]).toMatchObject({ start: '2027-05-10', end: '2027-05-14' });
    for (const p of ACADEMIC_PRESETS) {
      expect(checkRanges([...p.breaks, ...p.finalsRanges], 'range')).toEqual([]);
      expect(buildNights({ ...defaultTermSettings(p.start, p.end), breaks: p.breaks }).length).toBeGreaterThan(90);
    }
  });

  it('checkRanges explains bad ranges', () => {
    expect(checkRanges([{ name: 'x', start: '2026-11-30', end: '2026-11-21' }], 'Break')).toEqual([
      'Break 1 (x): the end date is before the start date.',
    ]);
    expect(checkRanges([{ name: '', start: '', end: '2026-11-21' }], 'Break')[0]).toMatch(/pick a start and an end date/);
  });

  it('the algorithm still produces valid schedules with a break, finals week and a double night', () => {
    const fall = findPreset('mizzou-fall-2026')!;
    const input = makeInput({
      ras: 16,
      start: fall.start,
      weeks: 17,
      extraDays: 5,
      excluded: [],
      overrides: [{ date: '2026-09-05', required: 2 }, ...breakOverrides(fall.breaks)],
      settings: { maxRuns: 12 },
    });
    expect(input.nights.some((n) => n.required === 2)).toBe(true);
    const out = generate(input);
    expect(out.feasibility.problems).toEqual([]);
    expect(out.schedules.length).toBeGreaterThan(0);
    for (const s of out.schedules) {
      expect(validate(input, s.assignments)).toEqual([]);
      expect(s.assignments['2026-09-05']).toHaveLength(2);
      expect(s.assignments['2026-11-24']).toBeUndefined(); // a break night
    }
  });

  it('too many blackouts on a double night is reported before generating', () => {
    const input = makeInput({ ras: 4, weeks: 4, overrides: [{ date: '2026-09-05', required: 2 }], blackoutMin: 0, blackoutMax: 0 });
    for (const r of input.ras.slice(1)) r.blackout = ['2026-09-05'];
    expect(preflight(input).problems.join(' ')).toMatch(/Sat Sep 5 needs 2 RAs but only 1 is available/);
  });
});

/** Breaks as required=0 overrides, the way a fixture without TermSettings expresses them. */
function breakOverrides(breaks: { start: string; end: string }[]) {
  const out: { date: string; required: number }[] = [];
  for (const b of breaks) {
    for (let d = new Date(`${b.start}T00:00:00Z`); d <= new Date(`${b.end}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
      out.push({ date: d.toISOString().slice(0, 10), required: 0 });
    }
  }
  return out;
}
