import { describe, expect, it } from 'vitest';
import { buildNights, defaultTermSettings } from '../src/index.js';

describe('buildNights', () => {
  const term = defaultTermSettings('2026-08-24', '2026-12-13'); // 16 weeks

  it('default case: 112 nights, 48 Thu/Fri/Sat', () => {
    const nights = buildNights(term);
    expect(nights).toHaveLength(112);
    expect(nights.filter((n) => n.isWeekend)).toHaveLength(48);
    expect(nights.every((n) => n.required === 1)).toBe(true);
  });

  it('handles excluded nights and overrides', () => {
    const nights = buildNights({ ...term, excludedDates: ['2026-11-25', '2026-11-26'] }, [
      { date: '2026-08-27', required: 2 },
      { date: '2026-08-30', isWeekend: true }, // a Sunday marked weekend by admin
      { date: '2026-09-01', required: 0 }, // excluded via override
      { date: '2026-09-02', lockedRaIds: ['a'], forbiddenRaIds: ['b'] },
    ]);
    expect(nights).toHaveLength(109);
    expect(nights.find((n) => n.date === '2026-11-25')).toBeUndefined();
    expect(nights.find((n) => n.date === '2026-08-27')!.required).toBe(2);
    expect(nights.find((n) => n.date === '2026-08-30')!.isWeekend).toBe(true);
    expect(nights.find((n) => n.date === '2026-09-02')).toMatchObject({ lockedRaIds: ['a'], forbiddenRaIds: ['b'] });
  });

  it('supports ranges that are not whole weeks', () => {
    expect(buildNights(defaultTermSettings('2026-08-26', '2026-08-28'))).toHaveLength(3);
  });

  it('rejects an end before the start', () => {
    expect(() => buildNights(defaultTermSettings('2026-08-26', '2026-08-01'))).toThrow(/before/);
  });
});
