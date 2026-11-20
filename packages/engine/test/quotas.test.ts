import { describe, expect, it } from 'vitest';
import { compileModel } from '../src/model.js';
import { chooseQuotas, computeCapacity } from '../src/quotas.js';
import { createRng } from '../src/rng.js';
import { makeInput } from './fixtures.js';

function quotasFor(ras: number, weeks = 16, extraDays = 0, pins: string[] = []) {
  const m = compileModel(makeInput({ ras, weeks, extraDays, settings: { extraShiftPins: pins } }));
  const q = chooseQuotas(m, computeCapacity(m), createRng(3), 2)!;
  const totals = Array.from({ length: m.R }, (_, r) => q.weekend[r]! + q.weekday[r]!);
  return { m, q, totals };
}

describe('quota split', () => {
  it('default case: everyone gets exactly 7 nights, 3 weekend + 4 weeknights', () => {
    const { q, totals } = quotasFor(16);
    expect(new Set(totals)).toEqual(new Set([7]));
    expect(new Set(q.weekend)).toEqual(new Set([3]));
    expect(new Set(q.weekday)).toEqual(new Set([4]));
  });

  for (const [ras, weeks, extra] of [[15, 16, 0], [17, 16, 0], [12, 10, 0], [24, 16, 3], [8, 16, 3]] as const) {
    it(`${ras} RAs, ${weeks}w+${extra}d: totals and weekends are floor/ceil, sums match`, () => {
      const { m, q, totals } = quotasFor(ras, weeks, extra);
      expect(totals.reduce((a, b) => a + b, 0)).toBe(m.T);
      expect(Array.from(q.weekend).reduce((a, b) => a + b, 0)).toBe(m.W);
      for (const t of totals) expect([Math.floor(m.T / ras), Math.ceil(m.T / ras)]).toContain(t);
      for (const w of q.weekend) expect([Math.floor(m.W / ras), Math.ceil(m.W / ras)]).toContain(w);
      for (const d of q.weekday) expect([Math.floor(m.D / ras), Math.ceil(m.D / ras)]).toContain(d);
    });
  }

  it('honours extra-shift pins', () => {
    // 15 RAs: 112 = 7×15 + 7 → 7 RAs get an 8th shift.
    for (let seed = 0; seed < 5; seed++) {
      const { m, totals } = quotasFor(15, 16, 0, ['ra3', 'ra11']);
      expect(totals[m.raIndex.get('ra3')!]).toBe(8);
      expect(totals[m.raIndex.get('ra11')!]).toBe(8);
    }
  });
});
