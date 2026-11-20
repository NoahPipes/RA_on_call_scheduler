import { describe, expect, it } from 'vitest';
import { generate, preflight } from '../src/index.js';
import { makeInput } from './fixtures.js';
import { tinyInput } from './helpers.js';

describe('pre-flight feasibility', () => {
  it('default case is feasible', () => {
    expect(preflight(makeInput({ ras: 16 }))).toMatchObject({ ok: true, problems: [] });
  });

  it('fixed 3 weekends with 15 RAs explains the mismatch', () => {
    const r = preflight(makeInput({ ras: 15, settings: { weekendQuota: 3 } }));
    expect(r.ok).toBe(false);
    expect(r.problems[0]).toBe(
      'Fixed weekend count doesn\'t add up: 3 per RA × 15 RAs = 45, but there are 48 weekend slots. ' +
        'Set weekend nights per RA to "auto" or change the count.',
    );
  });

  it('fixed 3 weekends with 16 RAs is fine', () => {
    expect(preflight(makeInput({ ras: 16, settings: { weekendQuota: 3 } })).ok).toBe(true);
  });

  it('a night everyone blacked out', () => {
    const r = preflight(
      tinyInput('2026-08-24', '2026-08-30', [{ blackout: ['2026-08-27'] }, { blackout: ['2026-08-27'] }]),
    );
    expect(r.problems).toContain('Thu Aug 27 needs 1 RA but only 0 are available (2 blacked it out).');
  });

  it('an RA whose open days cannot fit their shifts', () => {
    // 14 nights, 2 RAs → 7 shifts each; with gap 2 an RA needs 7 nights spaced apart.
    // Blacking out the first two nights leaves 12 days → at most 6 shifts.
    const r = preflight(tinyInput('2026-08-24', '2026-09-06', [{ name: 'Maya', blackout: ['2026-08-24', '2026-08-25'] }, {}]));
    expect(r.ok).toBe(false);
    expect(r.problems).toContain(
      'Maya can work at most 6 nights given their blackouts and the 2-day gap, but needs 7.',
    );
  });

  it('an RA with too few open weekend nights', () => {
    const wk = ['2026-08-27', '2026-08-28', '2026-08-29', '2026-09-03', '2026-09-04'];
    const r = preflight(tinyInput('2026-08-24', '2026-09-06', [{ name: 'Jo', blackout: wk }, {}, {}]));
    expect(r.problems.some((p) => p.startsWith('Jo has too few open weekend nights'))).toBe(true);
  });

  it('more shifts per RA than the gap allows', () => {
    // 7 nights, 1 RA → 7 shifts but gap 2 allows only 4.
    const r = preflight(tinyInput('2026-08-24', '2026-08-30', [{}]));
    expect(r.problems.some((p) => p.startsWith('Each RA needs 7 shifts, but with a 2-day minimum gap only 4 fit'))).toBe(
      true,
    );
  });

  it('lock conflicts', () => {
    const r = preflight(
      tinyInput('2026-08-24', '2026-09-06', [{ id: 'n', name: 'Noah', blackout: ['2026-08-31'] }, {}], {}, [
        { date: '2026-08-31', lockedRaIds: ['n'] },
        { date: '2026-09-01', lockedRaIds: ['n'] },
      ]),
    );
    expect(r.problems).toEqual(
      expect.arrayContaining([
        'Noah is locked to Mon Aug 31 but marked it as a blackout day.',
        'Noah is locked to Mon Aug 31 and Tue Sep 1, which breaks the 2-day minimum gap.',
      ]),
    );
  });

  it('generate() returns no schedules when infeasible', () => {
    const out = generate(makeInput({ ras: 15, settings: { weekendQuota: 3 } }));
    expect(out.feasibility.ok).toBe(false);
    expect(out.schedules).toEqual([]);
    expect(out.stats.runs).toBe(0);
  });
});
