import { describe, expect, it } from 'vitest';
import { generate, ScheduleGenerator, validate } from '../src/index.js';
import type { EngineOutput } from '../src/index.js';
import { makeInput, type FixtureOptions } from './fixtures.js';

function expectAllValid(input: ReturnType<typeof makeInput>, out: EngineOutput) {
  expect(out.feasibility.problems).toEqual([]);
  expect(out.schedules.length).toBeGreaterThan(0);
  for (const s of out.schedules) expect(validate(input, s.assignments)).toEqual([]);
}

describe('edge cases: RA counts × date ranges', () => {
  const ranges: [string, Partial<FixtureOptions>][] = [
    ['10 weeks', { weeks: 10 }],
    ['16 weeks', { weeks: 16 }],
    ['16 weeks + 3 days', { weeks: 16, extraDays: 3 }],
  ];
  for (const ras of [8, 12, 15, 16, 17, 24]) {
    for (const [label, range] of ranges) {
      it(`${ras} RAs, ${label}`, () => {
        const input = makeInput({ ras, ...range, settings: { maxRuns: 12 } });
        const out = generate(input);
        expectAllValid(input, out);
        const counts = Object.values(out.schedules[0]!.perRa).map((r) => r.shifts);
        expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
      });
    }
  }
});

describe('special nights', () => {
  it('2 RAs per night on move-in weekend', () => {
    const overrides = ['2026-08-27', '2026-08-28', '2026-08-29'].map((date) => ({ date, required: 2 }));
    const input = makeInput({ ras: 16, overrides, settings: { maxRuns: 15 } });
    const out = generate(input);
    expectAllValid(input, out);
    expect(out.schedules[0]!.assignments['2026-08-28']).toHaveLength(2);
  });

  it('excluded nights are never scheduled', () => {
    const excluded = ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28'];
    const input = makeInput({ ras: 16, excluded, settings: { maxRuns: 15 } });
    const out = generate(input);
    expectAllValid(input, out);
    for (const d of excluded) expect(out.schedules[0]!.assignments[d]).toBeUndefined();
  });

  it('admin locks and forbids are respected in every schedule', () => {
    const overrides = [
      { date: '2026-10-31', lockedRaIds: ['ra1'] },
      { date: '2026-09-05', lockedRaIds: ['ra2'], forbiddenRaIds: ['ra3'] },
      { date: '2026-09-10', forbiddenRaIds: ['ra1', 'ra2', 'ra4', 'ra5'] },
    ];
    const input = makeInput({ ras: 16, overrides, settings: { maxRuns: 20 } });
    const out = generate(input);
    expectAllValid(input, out);
    for (const s of out.schedules) {
      expect(s.assignments['2026-10-31']).toContain('ra1');
      expect(s.assignments['2026-09-05']).toEqual(['ra2']);
      expect(s.assignments['2026-09-10']).not.toEqual(expect.arrayContaining(['ra1']));
    }
  });

  it('fixed weekend quota', () => {
    const input = makeInput({ ras: 16, settings: { weekendQuota: 3, maxRuns: 10 } });
    const out = generate(input);
    expectAllValid(input, out);
    for (const r of Object.values(out.schedules[0]!.perRa)) expect(r.weekendShifts).toBe(3);
  });

  it('extra-shift pins carry through local search', () => {
    const input = makeInput({ ras: 15, settings: { extraShiftPins: ['ra5'], maxRuns: 15 } });
    const out = generate(input);
    expectAllValid(input, out);
    for (const s of out.schedules) expect(s.perRa.ra5!.shifts).toBe(8);
  });

  it('minimum gap of 3', () => {
    const input = makeInput({ ras: 16, settings: { minGapDays: 3, maxRuns: 10 } });
    expectAllValid(input, generate(input));
  });
});

describe('reproducibility', () => {
  it('same seed + same input = identical output', () => {
    const input = makeInput({ ras: 16, settings: { maxRuns: 20, seed: 99 } });
    const a = generate(input);
    const b = generate(input);
    expect(a.schedules).toEqual(b.schedules);
    expect(a.stats.runs).toBe(b.stats.runs);
  });

  it('slicing the work (as a Web Worker does) does not change the result', () => {
    const input = makeInput({ ras: 16, settings: { maxRuns: 15, seed: 5 } });
    const g = new ScheduleGenerator(input);
    while (g.step(1)) {
      /* tiny slices */
    }
    expect(g.result().schedules).toEqual(generate(input).schedules);
  });

  it('different seeds explore different schedules', () => {
    const a = generate(makeInput({ ras: 16, settings: { maxRuns: 5, seed: 1 } }));
    const b = generate(makeInput({ ras: 16, settings: { maxRuns: 5, seed: 2 } }));
    expect(a.schedules[0]!.assignments).not.toEqual(b.schedules[0]!.assignments);
  });

  it('echoes the settings used', () => {
    const input = makeInput({ ras: 16, settings: { maxRuns: 3, seed: 1234 } });
    expect(generate(input).settings).toEqual(input.settings);
  });
});

describe('progress and cancel', () => {
  it('reports progress and stops on cancel', () => {
    const g = new ScheduleGenerator(makeInput({ ras: 16, settings: { maxRuns: 1000 } }));
    g.step(1);
    expect(g.progress.runs).toBeGreaterThan(0);
    expect(g.progress.fraction).toBeGreaterThan(0);
    g.cancel();
    expect(g.step(1)).toBe(false);
    expect(g.result().stats.cancelled).toBe(true);
  });

  it('stops on the time budget', () => {
    let t = 0;
    const g = new ScheduleGenerator(makeInput({ ras: 16, settings: { maxRuns: 1000, timeBudgetMs: 100 } }), {
      now: () => (t += 30),
    });
    while (g.step(1000)) {
      /* run */
    }
    const s = g.result().stats;
    expect(s.runs).toBeLessThan(10);
    expect(s.stoppedByTime).toBe(true);
  });
});

describe('quality and performance (spec "done when")', () => {
  it('16 RAs × 112 nights returns 10+ distinct valid schedules quickly', () => {
    const input = makeInput({ ras: 16, settings: { maxRuns: 5000, timeBudgetMs: 6_000 } });
    const t0 = Date.now();
    const out = generate(input);
    expect(Date.now() - t0).toBeLessThan(8_000);
    expectAllValid(input, out);
    expect(out.schedules.length).toBeGreaterThanOrEqual(10);
    expect(out.stats.shortlistDiversity).toBeGreaterThanOrEqual(0.1);
    expect(out.stats.failedRuns).toBe(0);
    // Most nights should be someone's top pick or backup.
    const best = Object.values(out.schedules[0]!.perRa);
    const neutrals = best.reduce((a, r) => a + r.neutrals, 0);
    expect(neutrals / 112).toBeLessThan(0.3);
  });
});
