import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addDays, buildNights, defaultTermSettings, ScheduleGenerator, validate, withDefaults } from '../src/index.js';
import type { EngineInput } from '../src/index.js';

/** Random (possibly infeasible) inputs: RA counts, ranges, blackouts, 2-RA nights, locks, forbids. */
const inputArb = fc
  .record({
    ras: fc.integer({ min: 2, max: 14 }),
    days: fc.integer({ min: 14, max: 56 }),
    startOffset: fc.integer({ min: 0, max: 6 }),
    blackoutRate: fc.double({ min: 0, max: 0.35, noNaN: true }),
    prefRate: fc.double({ min: 0, max: 0.4, noNaN: true }),
    doubles: fc.integer({ min: 0, max: 3 }),
    locks: fc.integer({ min: 0, max: 3 }),
    minGap: fc.integer({ min: 1, max: 3 }),
    fixedWeekend: fc.boolean(),
    seed: fc.integer({ min: 0, max: 2 ** 31 - 1 }),
    prefSeed: fc.integer({ min: 0, max: 2 ** 31 - 1 }),
  })
  .map((p): EngineInput => {
    let s = p.prefSeed || 1;
    const rand = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32);
    const start = addDays('2026-08-24', p.startOffset);
    const term = defaultTermSettings(start, addDays(start, p.days - 1));
    const overrides = [];
    for (let i = 0; i < p.doubles; i++) overrides.push({ date: addDays(start, Math.floor(rand() * p.days)), required: 2 });
    const nights = buildNights(term, overrides);
    for (let i = 0; i < p.locks; i++) {
      const n = nights[Math.floor(rand() * nights.length)]!;
      n.lockedRaIds = [`r${Math.floor(rand() * p.ras)}`];
      n.forbiddenRaIds = [`r${Math.floor(rand() * p.ras)}`].filter((id) => !n.lockedRaIds.includes(id));
    }
    const ras = Array.from({ length: p.ras }, (_, i) => {
      const top: string[] = [];
      const backup: string[] = [];
      const blackout: string[] = [];
      for (const n of nights) {
        const x = rand();
        if (x < p.blackoutRate) blackout.push(n.date);
        else if (x < p.blackoutRate + p.prefRate) top.push(n.date);
        else if (x < p.blackoutRate + 2 * p.prefRate) backup.push(n.date);
      }
      return { id: `r${i}`, name: `R${i}`, top, backup, blackout, rules: [] };
    });
    const W = nights.filter((n) => n.isWeekend).reduce((a, n) => a + n.required, 0);
    return {
      nights,
      ras,
      settings: withDefaults({
        seed: p.seed,
        maxRuns: 3,
        timeBudgetMs: 60_000,
        minGapDays: p.minGap,
        weekendQuota: p.fixedWeekend && W % p.ras === 0 ? W / p.ras : 'auto',
        localSearch: { maxNoImprove: 300, maxMoves: 3_000 },
      }),
    };
  });

describe('property: every output schedule passes the validator', () => {
  it('holds for random inputs', () => {
    let feasibleWithSchedules = 0;
    fc.assert(
      fc.property(inputArb, (input) => {
        const g = new ScheduleGenerator(input);
        while (g.step(1_000)) {
          /* run */
        }
        const out = g.result();
        expect(g.invalidRuns).toBe(0);
        if (!out.feasibility.ok) expect(out.schedules).toEqual([]);
        for (const s of out.schedules) expect(validate(input, s.assignments)).toEqual([]);
        if (out.schedules.length) feasibleWithSchedules++;
      }),
      { numRuns: 150, seed: 20261120 },
    );
    // Sanity: the generator isn't trivially vacuous.
    expect(feasibleWithSchedules).toBeGreaterThan(30);
  });
});
