import { describe, expect, it } from 'vitest';
import { dayNumber, describeRule, generate, ruleSatisfaction, ruleStatus, scoreComments, spreadScore, validateRule, DEFAULT_WEIGHTS } from '../src/index.js';
import type { Rule, RuleContext } from '../src/index.js';
import { makeInput } from './fixtures.js';
import { tinyInput } from './helpers.js';

// Term: Mon Aug 24 .. Sun Sep 20 2026 (28 nights). Thu/Fri/Sat are weekend.
const START = dayNumber('2026-08-24');
const END = dayNumber('2026-09-20');
const d = (iso: string) => dayNumber(iso);
const weekendWd = new Set([4, 5, 6]);

function ctx(dates: string[], others: Record<string, string[]> = {}): RuleContext {
  const days = dates.map(d).sort((a, b) => a - b);
  return {
    termStart: START,
    termEnd: END,
    weekendWeekdays: weekendWd,
    days,
    weekend: days.map((x) => weekendWd.has(new Date(x * 86400000).getUTCDay())),
    daysOf: (id) => (others[id] ?? []).map(d).sort((a, b) => a - b),
  };
}
const sat = (rule: Rule, c: RuleContext) => ruleSatisfaction(rule, c)!;

describe('rule satisfaction (spec 6.1)', () => {
  // Wednesdays: Aug 26, Sep 2, Sep 9, Sep 16. Weekend: Aug 27/28/29 ...
  const twoWedTwoMonOneSat = ctx(['2026-08-26', '2026-09-02', '2026-08-31', '2026-09-07', '2026-08-29']);

  it('prefer_weekday: share of the shifts that could be on those days', () => {
    // 4 weeknight shifts, 2 on Wednesday → 0.5 (the Saturday doesn't count against them)
    expect(sat({ type: 'prefer_weekday', weekdays: [3], strength: 2 }, twoWedTwoMonOneSat)).toBeCloseTo(0.5);
    // A weekend weekday is measured against weekend shifts: 1 Saturday of 1 weekend shift
    expect(sat({ type: 'prefer_weekday', weekdays: [6], strength: 2 }, twoWedTwoMonOneSat)).toBeCloseTo(1);
    // Mixed set → all shifts: Wed + Sat = 3 of 5
    expect(sat({ type: 'prefer_weekday', weekdays: [3, 6], strength: 2 }, twoWedTwoMonOneSat)).toBeCloseTo(0.6);
  });
  it('avoid_weekday: 1 − share', () => {
    expect(sat({ type: 'avoid_weekday', weekdays: [1], strength: 1 }, twoWedTwoMonOneSat)).toBeCloseTo(0.5);
  });
  it('prefer_period: thirds of the term or a date range', () => {
    const early = ctx(['2026-08-24', '2026-08-26', '2026-09-15']);
    expect(sat({ type: 'prefer_period', period: 'early', strength: 2 }, early)).toBeCloseTo(2 / 3);
    expect(sat({ type: 'prefer_period', period: 'late', strength: 2 }, early)).toBeCloseTo(1 / 3);
    expect(sat({ type: 'prefer_period', period: 'middle', strength: 2 }, early)).toBeCloseTo(0);
    expect(sat({ type: 'prefer_period', period: { start: '2026-08-25', end: '2026-08-27' }, strength: 2 }, early)).toBeCloseTo(1 / 3);
  });
  it('avoid_period: 1 − share in range', () => {
    const c = ctx(['2026-09-01', '2026-09-03', '2026-09-10', '2026-09-12']);
    expect(sat({ type: 'avoid_period', start: '2026-08-31', end: '2026-09-06', strength: 1 }, c)).toBeCloseTo(0.5);
  });
  it('after_ra / before_ra: shifts within N nights after/before the other RA', () => {
    const c = ctx(['2026-08-25', '2026-08-30', '2026-09-10'], { aaron: ['2026-08-24', '2026-08-28', '2026-09-11'] });
    expect(sat({ type: 'after_ra', otherRaId: 'aaron', withinNights: 1, strength: 2 }, c)).toBeCloseTo(1 / 3); // Aug 25
    expect(sat({ type: 'after_ra', otherRaId: 'aaron', withinNights: 2, strength: 2 }, c)).toBeCloseTo(2 / 3); // + Aug 30
    expect(sat({ type: 'before_ra', otherRaId: 'aaron', withinNights: 1, strength: 2 }, c)).toBeCloseTo(1 / 3); // Sep 10
  });
  it('apart_from_ra: shifts at least N nights from theirs', () => {
    const c = ctx(['2026-08-25', '2026-09-05'], { jordan: ['2026-08-26'] });
    expect(sat({ type: 'apart_from_ra', otherRaId: 'jordan', atLeastNights: 2, strength: 2 }, c)).toBeCloseTo(0.5);
  });
  it('spread_out / bunch_up: evenness of spacing', () => {
    // 4 shifts in 28 days: ideal positions are days 3, 10, 17, 24 (0-based)
    const even = ctx(['2026-08-27', '2026-09-03', '2026-09-10', '2026-09-17']);
    const bunched = ctx(['2026-08-24', '2026-08-26', '2026-08-28', '2026-08-30']);
    expect(spreadScore(even)).toBeCloseTo(1, 1);
    expect(spreadScore(bunched)).toBe(0);
    expect(sat({ type: 'bunch_up', strength: 2 }, bunched)).toBe(1);
    expect(sat({ type: 'spread_out', strength: 2 }, even)).toBeGreaterThan(sat({ type: 'spread_out', strength: 2 }, bunched));
  });
  it('note_only is not scored', () => {
    expect(ruleSatisfaction({ type: 'note_only', text: 'hi' }, ctx([]))).toBeNull();
  });
  it('status thresholds come from settings', () => {
    expect(ruleStatus(0.8, DEFAULT_WEIGHTS)).toBe('met');
    expect(ruleStatus(0.5, DEFAULT_WEIGHTS)).toBe('partial');
    expect(ruleStatus(0.1, DEFAULT_WEIGHTS)).toBe('missed');
    expect(ruleStatus(0.5, { ruleMetAt: 0.5, ruleMissedBelow: 0.1 })).toBe('met');
  });
});

describe('scoreComments (spec 6.3)', () => {
  it('Σ satisfaction × strength × multiplier', () => {
    const input = tinyInput('2026-08-24', '2026-08-30', [
      { id: 'a', rules: [{ type: 'prefer_weekday', weekdays: [1], strength: 3 }, { type: 'note_only', text: 'x' }] },
      { id: 'b', rules: [{ type: 'avoid_weekday', weekdays: [2], strength: 1 }] },
    ]);
    const a = { '2026-08-24': ['a'], '2026-08-25': ['b'], '2026-08-26': ['a'], '2026-08-27': ['b'], '2026-08-28': ['a'], '2026-08-29': ['b'], '2026-08-30': ['a'] };
    const c = scoreComments(input, a);
    // a: weeknights Mon, Wed, Sun → 1 of 3 Mondays → 1/3 × 3 × 6 = 6. b: Tue of weeknights {Tue} → 1 − 1 = 0.
    expect(c.results).toHaveLength(2);
    expect(c.commentScore).toBeCloseTo(6);
    expect(c.missed).toBe(1);
    expect(c.partial).toBe(1);
    const doubled = { ...input, settings: { ...input.settings, weights: { ...input.settings.weights, commentMultiplier: 12 } } };
    expect(scoreComments(doubled, a).commentScore).toBeCloseTo(12);
  });
});

describe('validateRule (spec 6.2)', () => {
  const v = { raIds: new Set(['a', 'b']), selfId: 'a', termStart: '2026-08-24', termEnd: '2026-12-13' };
  it('accepts valid rules and normalises them', () => {
    expect(validateRule({ type: 'prefer_weekday', weekdays: [5, 3, 3], strength: 2 }, v).rule).toEqual({
      type: 'prefer_weekday', weekdays: [3, 5], strength: 2,
    });
    expect(validateRule({ type: 'after_ra', otherRaId: 'b', withinNights: 1, strength: 3 }, v).error).toBeUndefined();
  });
  it('turns invalid rules into note_only with the reason', () => {
    const cases: unknown[] = [
      { type: 'make_coffee', strength: 2 },
      { type: 'after_ra', otherRaId: 'zed', withinNights: 1, strength: 2 },
      { type: 'after_ra', otherRaId: 'a', withinNights: 1, strength: 2 }, // self
      { type: 'avoid_period', start: '2027-01-01', end: '2027-01-07', strength: 1 },
      { type: 'prefer_weekday', weekdays: [9], strength: 2 },
      { type: 'spread_out', strength: 5 },
      null,
    ];
    for (const c of cases) {
      const r = validateRule(c, v, 'original comment');
      expect(r.rule).toEqual({ type: 'note_only', text: 'original comment' });
      expect(r.error).toBeTruthy();
    }
  });
  it('clips an avoid range hanging over the end of the term', () => {
    expect(validateRule({ type: 'avoid_period', start: '2026-12-07', end: '2026-12-20', strength: 1 }, v).rule).toEqual({
      type: 'avoid_period', start: '2026-12-07', end: '2026-12-13', strength: 1,
    });
  });
  it('describes rules for the admin', () => {
    expect(describeRule({ type: 'prefer_weekday', weekdays: [3], strength: 3 })).toBe('Prefers Wednesdays (strong)');
    expect(describeRule({ type: 'after_ra', otherRaId: 'b', withinNights: 1, strength: 1 }, () => 'Aaron')).toBe(
      'Within 1 night after Aaron (weak)',
    );
  });
});

describe('re-ranking the shortlist (spec 5.1 step 7)', () => {
  it('comments shift the winner toward schedules that satisfy them', () => {
    let improved = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const input = makeInput({ ras: 16, seed, settings: { maxRuns: 60, seed } });
      // A few RAs with different, competing-free wishes.
      input.ras[0]!.rules = [{ type: 'prefer_weekday', weekdays: [1], strength: 3 }];
      input.ras[1]!.rules = [{ type: 'prefer_period', period: 'early', strength: 3 }];
      input.ras[2]!.rules = [{ type: 'after_ra', otherRaId: 'ra4', withinNights: 1, strength: 3 }];
      input.ras[4]!.rules = [{ type: 'spread_out', strength: 3 }];
      input.ras[5]!.rules = [{ type: 'prefer_period', period: 'late', strength: 2 }];
      const out = generate(input);
      const byBase = [...out.schedules].sort((a, b) => a.baseRank - b.baseRank)[0]!;
      const winner = out.schedules[0]!;
      expect(winner.totalScore).toBeGreaterThanOrEqual(byBase.totalScore);
      expect(winner.commentScore).toBeGreaterThanOrEqual(byBase.commentScore);
      if (winner.commentScore > byBase.commentScore) improved++;
      // Re-ranking only reorders the shortlist; it never pulls in new schedules.
      expect(new Set(out.schedules.map((s) => s.baseRank))).toEqual(new Set(out.schedules.map((_, i) => i + 1)));
    }
    expect(improved).toBeGreaterThanOrEqual(3);
  });

  it('with no rules, order is by base score', () => {
    const out = generate(makeInput({ ras: 16, settings: { maxRuns: 30 } }));
    out.schedules.forEach((s, i) => {
      expect(s.baseRank).toBe(i + 1);
      expect(s.commentScore).toBe(0);
    });
  });
});
