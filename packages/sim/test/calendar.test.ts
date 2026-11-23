import { generate, preflight, validate, weekdayOf } from '@ra/engine';
import { describe, expect, it } from 'vitest';
import { buildReport, formatReport, simulate } from '../src/index';

describe('simulator: academic calendar, breaks, finals, double nights', () => {
  const fall = { ras: 16, seed: 42, contention: 0.5, preset: 'mizzou-fall-2026', doubleFirstGame: true } as const;

  it('uses the Mizzou fall calendar: dates, Thanksgiving recess skipped, finals flagged', () => {
    const sim = simulate(fall);
    expect([sim.term.startDate, sim.term.endDate]).toEqual(['2026-08-24', '2026-12-18']);
    const dates = sim.nights.map((n) => n.date);
    expect(dates.length).toBe(117 - 8);
    expect(dates.some((d) => d >= '2026-11-21' && d <= '2026-11-28')).toBe(false);
    expect(sim.nights.filter((n) => n.finals).map((n) => n.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
  });

  it('the first football Saturday is a two-RA night, and pick counts follow the extra slot', () => {
    const sim = simulate(fall);
    expect(sim.doubleNights).toHaveLength(1);
    const night = sim.nights.find((n) => n.date === sim.doubleNights[0])!;
    expect(night.required).toBe(2);
    expect(weekdayOf(night.date)).toBe(6);
    expect(sim.hotNights).toContain(night.date);
    expect(sim.overrides).toContainEqual({ date: night.date, required: 2 });
    const without = simulate({ ...fall, doubleFirstGame: false });
    expect(sim.nights.reduce((a, n) => a + n.required, 0)).toBe(without.nights.reduce((a, n) => a + n.required, 0) + 1);
  });

  it('the first football Saturday is the earliest of the simulated game Saturdays', () => {
    const sim = simulate(fall);
    const sats = sim.hotNights.filter((d) => weekdayOf(d) === 6 && d !== '2026-10-31');
    expect(sim.doubleNights[0]).toBe(sats[0]);
  });

  it('extra two-RA nights can be added, and unknown dates are ignored', () => {
    const sim = simulate({ ...fall, doubleDates: ['2026-10-10', '1999-01-01'] });
    expect(sim.doubleNights).toContain('2026-10-10');
    expect(sim.doubleNights).not.toContain('1999-01-01');
  });

  it('fake RAs never pick a break night, and every fake submission still passes form validation', () => {
    for (const seed of [1, 2, 3, 4]) {
      const sim = simulate({ ...fall, seed });
      for (const r of sim.ras) {
        const all = [...r.submission.top, ...r.submission.backup, ...r.submission.blackout];
        expect(all.some((d) => d >= '2026-11-21' && d <= '2026-11-28')).toBe(false);
        expect(r.check.errors, `${r.firstName}: ${r.check.errors.join(' ')}`).toEqual([]);
      }
    }
  });

  it('the night before the break is a hot night', () => {
    expect(simulate(fall).hotNights).toContain('2026-11-20');
  });

  it('the spring preset sets January–May with its own recess and finals', () => {
    const sim = simulate({ ras: 12, seed: 3, contention: 0.5, preset: 'mizzou-spring-2027' });
    expect([sim.term.startDate, sim.term.endDate]).toEqual(['2027-01-19', '2027-05-14']);
    expect(sim.nights.some((n) => n.date >= '2027-03-27' && n.date <= '2027-04-03')).toBe(false);
    expect(sim.nights.filter((n) => n.finals)).toHaveLength(5);
  });

  it('generates valid schedules for the fall calendar with a double night', () => {
    const sim = simulate({ ...fall, engine: { maxRuns: 15 } });
    expect(preflight(sim.input).problems).toEqual([]);
    const out = generate(sim.input);
    expect(out.schedules.length).toBeGreaterThan(0);
    for (const s of out.schedules) {
      expect(validate(sim.input, s.assignments)).toEqual([]);
      expect(s.assignments[sim.doubleNights[0]!]).toHaveLength(2);
    }
  });

  it('the report states the calendar', () => {
    const sim = simulate({ ...fall, engine: { maxRuns: 5 } });
    const text = formatReport(buildReport(sim, generate(sim.input)));
    expect(text).toMatch(/Calendar: +8 night\(s\) skipped for breaks · 5 finals-week night\(s\) · two-RA nights: Sat /);
  });

  it('an unknown preset is an error; no preset changes nothing', () => {
    expect(() => simulate({ ras: 8, seed: 1, contention: 0.5, preset: 'nope' })).toThrow(/Unknown calendar preset/);
    const plain = simulate({ ras: 16, seed: 42, contention: 0.5 });
    expect(plain.nights).toHaveLength(112);
    expect(plain.doubleNights).toEqual([]);
  });
});

describe('pilot mode: fake RAs filling a real term', () => {
  it('pick counts follow the total RA count, not just the fake ones', () => {
    const fillers = simulate({ ras: 15, pickCountRas: 16, seed: 5, contention: 0.5 });
    const full = simulate({ ras: 16, seed: 5, contention: 0.5 });
    expect(fillers.counts).toEqual(full.counts);
    expect(fillers.counts.topPicks).toBe(7);
    for (const r of fillers.ras) expect(r.check.errors, r.firstName).toEqual([]);
  });

  it('fake names avoid the real RAs\' first names', () => {
    const sim = simulate({ ras: 6, seed: 1, contention: 0.5, avoidNames: ['aaron', 'Maya'] });
    const first = sim.ras.map((r) => r.firstName);
    expect(first).not.toContain('Aaron');
    expect(first).not.toContain('Maya');
    expect(new Set(first).size).toBe(6);
  });

  it('works on an existing term\'s settings and per-night overrides (breaks, finals, a double night)', () => {
    const base = simulate({ ras: 16, seed: 9, contention: 0.5, preset: 'mizzou-fall-2026', doubleFirstGame: true });
    const fill = simulate({ ras: 12, pickCountRas: 16, seed: 9, contention: 0.5, term: base.term, overrides: base.overrides });
    expect(fill.nights.map((n) => n.date)).toEqual(base.nights.map((n) => n.date));
    expect(fill.nights.filter((n) => n.required === 2)).toHaveLength(1);
    expect(fill.counts).toEqual(base.counts);
  });
});
