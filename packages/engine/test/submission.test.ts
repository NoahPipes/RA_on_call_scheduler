import { describe, expect, it } from 'vitest';
import { buildNights, checkSubmission, defaultTermSettings, pickCounts } from '../src/index.js';

const term = defaultTermSettings('2026-08-24', '2026-12-13');
const nights = buildNights({ ...term, excludedDates: ['2026-11-26'] });
const opts = { minGapDays: 2, commentMaxLength: 500 };

describe('pickCounts', () => {
  it('default case: 7 tops, 7 backups, 10–20 blackouts, 3 weekend', () => {
    const c = pickCounts(term, buildNights(term), 16);
    expect(c).toEqual({ topPicks: 7, backups: 7, blackoutMin: 10, blackoutMax: 20, weekendQuota: 3, shiftsMin: 7, shiftsMax: 7 });
  });
  it('uneven: uses the larger shift count; admin can add extra picks', () => {
    const c = pickCounts({ ...term, topPicksExtra: 2 }, buildNights(term), 15);
    expect(c.shiftsMin).toBe(7);
    expect(c.shiftsMax).toBe(8);
    expect(c.topPicks).toBe(10);
    expect(c.backups).toBe(10);
    expect(c.weekendQuota).toBe(4);
  });
  it('explicit backup count', () => {
    expect(pickCounts({ ...term, backupsPerRa: 5 }, buildNights(term), 16).backups).toBe(5);
  });
});

describe('checkSubmission', () => {
  const counts = pickCounts(term, nights, 16);
  // Thu/Fri/Sat: Aug 27/28/29, Sep 3/4/5, ...
  const good = {
    top: ['2026-08-27', '2026-08-29', '2026-09-04', '2026-08-24', '2026-09-01', '2026-09-08', '2026-09-14'],
    backup: ['2026-09-10', '2026-09-12', '2026-09-18', '2026-09-15', '2026-09-21', '2026-09-23', '2026-09-28'],
    blackout: ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10'],
    comment: 'I prefer Wednesdays',
  };
  it('accepts a valid form', () => {
    expect(checkSubmission(good, nights, counts, opts)).toEqual({ errors: [], warnings: [] });
  });
  it('counts must match exactly; blackouts within range', () => {
    const e = checkSubmission({ ...good, top: good.top.slice(1), blackout: good.blackout.slice(1) }, nights, counts, opts).errors;
    expect(e).toContain('Pick exactly 7 top picks (you have 6).');
    expect(e).toContain('Mark between 10 and 20 blackout days (you have 9).');
  });
  it('a day can only be one kind', () => {
    const e = checkSubmission({ ...good, backup: [...good.backup.slice(1), '2026-08-24'] }, nights, counts, opts).errors;
    expect(e[0]).toMatch(/only be one kind.*Mon Aug 24/);
  });
  it('needs enough weekend nights among tops and backups', () => {
    const top = [...good.top.slice(1), '2026-09-16'];
    expect(checkSubmission({ ...good, top }, nights, counts, opts).errors).toContain(
      'Include at least 3 weekend nights in your top picks (you have 2).',
    );
  });
  it('warns on back-to-back top picks', () => {
    const top = [...good.top.slice(0, 6), '2026-08-28'];
    const r = checkSubmission({ ...good, top }, nights, counts, opts);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toContain('You picked Thu Aug 27 and Fri Aug 28; you can only get one.');
  });
  it('only dates inside the term and not excluded', () => {
    const top = [...good.top.slice(0, 6), '2026-11-26'];
    expect(checkSubmission({ ...good, top }, nights, counts, opts).errors[0]).toMatch(/Thu Nov 26/);
  });
  it('comment length', () => {
    expect(checkSubmission({ ...good, comment: 'x'.repeat(501) }, nights, counts, opts).errors).toContain(
      'Comment is too long (501/500 characters).',
    );
  });
});
