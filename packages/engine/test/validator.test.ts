import { describe, expect, it } from 'vitest';
import { validate } from '../src/index.js';
import type { Assignments } from '../src/index.js';
import { tinyInput } from './helpers.js';

// Mon Aug 24 .. Sun Aug 30: 7 nights (Thu/Fri/Sat = 27,28,29). 2 RAs: 3 or 4 shifts, 1 or 2 weekend.
const base = tinyInput(
  '2026-08-24',
  '2026-08-30',
  [
    { id: 'a', name: 'Aaron', blackout: ['2026-08-25'] },
    { id: 'b', name: 'Maya' },
  ],
  {},
  [{ date: '2026-08-30', lockedRaIds: ['a'], forbiddenRaIds: ['b'] }],
);
const good: Assignments = {
  '2026-08-24': ['a'],
  '2026-08-25': ['b'],
  '2026-08-26': ['a'],
  '2026-08-27': ['b'],
  '2026-08-28': ['a'],
  '2026-08-29': ['b'],
  '2026-08-30': ['a'],
};
const rules = (a: Assignments) => validate(base, a).map((v) => v.rule);

describe('validator', () => {
  it('accepts a valid schedule', () => {
    expect(validate(base, good)).toEqual([]);
  });
  it('coverage', () => {
    expect(rules({ ...good, '2026-08-24': [] })).toContain('coverage');
    expect(rules({ ...good, '2026-08-24': ['a', 'b'] })).toContain('coverage');
  });
  it('unknown nights and RAs, duplicates', () => {
    expect(rules({ ...good, '2026-09-01': ['a'] })).toContain('unknown_night');
    expect(rules({ ...good, '2026-08-24': ['zed'] })).toContain('unknown_ra');
    expect(rules({ ...good, '2026-08-24': ['a', 'a'] })).toContain('duplicate_ra');
  });
  it('blackouts', () => {
    const v = validate(base, { ...good, '2026-08-25': ['a'], '2026-08-24': ['b'] });
    expect(v.find((x) => x.rule === 'blackout')?.message).toMatch(/Aaron.*blackout.*Tue Aug 25/);
  });
  it('minimum gap', () => {
    expect(rules({ ...good, '2026-08-27': ['a'], '2026-08-26': ['b'] })).toContain('min_gap');
  });
  it('even load', () => {
    // b gets 5 shifts → a gets 2
    const a: Assignments = { ...good, '2026-08-24': ['b'], '2026-08-26': ['b'] };
    expect(rules(a)).toContain('even_load');
  });
  it('even weekends (auto) and fixed weekend count', () => {
    const swapped: Assignments = { ...good, '2026-08-28': ['b'], '2026-08-25': ['a'] };
    expect(rules(swapped)).toContain('even_weekends');
    const fixed = { ...base, settings: { ...base.settings, weekendQuota: 2 } };
    expect(validate(fixed, good).map((v) => v.rule)).toContain('even_weekends');
  });
  it('admin locks and forbids', () => {
    expect(rules({ ...good, '2026-08-30': ['b'] })).toEqual(expect.arrayContaining(['lock', 'forbidden']));
  });
});
