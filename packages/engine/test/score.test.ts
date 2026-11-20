import { describe, expect, it } from 'vitest';
import { countTightPairs, DEFAULT_WEIGHTS, isClumped, scoreSchedule } from '../src/index.js';
import { compileModel } from '../src/model.js';
import { ScheduleState } from '../src/state.js';
import { tinyInput } from './helpers.js';

// Mon Aug 24 .. Sun Sep 6 2026 (14 nights), 2 RAs → 7 shifts each.
const input = tinyInput('2026-08-24', '2026-09-06', [
  { id: 'a', top: ['2026-08-24', '2026-08-26'], backup: ['2026-08-28'] },
  { id: 'b', top: ['2026-08-25'] },
]);
const even = ['2026-08-24', '2026-08-26', '2026-08-28', '2026-08-30', '2026-09-01', '2026-09-03', '2026-09-05'];
const odd = ['2026-08-25', '2026-08-27', '2026-08-29', '2026-08-31', '2026-09-02', '2026-09-04', '2026-09-06'];
const assignments: Record<string, string[]> = Object.fromEntries([...even.map((d) => [d, ['a']]), ...odd.map((d) => [d, ['b']])]);

describe('base score components', () => {
  const { breakdown, perRa } = scoreSchedule(input, assignments);
  const w = DEFAULT_WEIGHTS;

  it('top picks +10 each', () => {
    expect(perRa.a!.topsGranted).toBe(2);
    expect(perRa.b!.topsGranted).toBe(1);
    expect(breakdown.topPick).toBe(3 * w.topPick);
  });
  it('backups +4 each', () => {
    expect(perRa.a!.backupsGranted).toBe(1);
    expect(breakdown.backup).toBe(w.backup);
  });
  it('neutrals −2 each', () => {
    expect(perRa.a!.neutrals).toBe(4);
    expect(perRa.b!.neutrals).toBe(6);
    expect(breakdown.neutral).toBe(10 * w.neutral);
  });
  it('fairness −5 × (max − min tops)', () => {
    expect(breakdown.fairness).toBe(w.fairness * (2 - 1));
  });
  it('tight spacing −1 per pair exactly 2 days apart', () => {
    expect(perRa.a!.tightPairs).toBe(6);
    expect(breakdown.tightSpacing).toBe(12 * w.tightSpacing);
  });
  it('clumping −1 per RA with 3+ shifts in a 7-day window', () => {
    expect(perRa.a!.clumped).toBe(true);
    expect(breakdown.clumping).toBe(2 * w.clumping);
  });
  it('total is the sum', () => {
    const { total, ...parts } = breakdown;
    expect(total).toBe(Object.values(parts).reduce((x, y) => x + y, 0));
  });
  it('weights come from settings, not constants', () => {
    const custom = { ...input, settings: { ...input.settings, weights: { ...w, topPick: 100 } } };
    expect(scoreSchedule(custom, assignments).breakdown.topPick).toBe(300);
  });
});

describe('helpers', () => {
  it('countTightPairs', () => {
    expect(countTightPairs([1, 3, 5], 2)).toBe(2);
    expect(countTightPairs([1, 2, 3], 2)).toBe(1);
    expect(countTightPairs([1, 4, 8], 2)).toBe(0);
  });
  it('isClumped respects the window', () => {
    expect(isClumped([1, 3, 7], 7, 3)).toBe(true); // span 6 < 7
    expect(isClumped([1, 3, 8], 7, 3)).toBe(false); // span 7
    expect(isClumped([1, 3], 7, 3)).toBe(false);
  });
});

describe('incremental scorer matches full scorer', () => {
  it('ScheduleState.score() equals scoreSchedule().total', () => {
    const m = compileModel(input);
    const st = new ScheduleState(m, { weekend: new Int32Array(2), weekday: new Int32Array(2) });
    for (const [date, ids] of Object.entries(assignments)) {
      st.add(m.raIndex.get(ids[0]!)!, m.dateIndex.get(date)!);
    }
    expect(st.initScore()).toBeCloseTo(scoreSchedule(input, assignments).breakdown.total);
  });
});
