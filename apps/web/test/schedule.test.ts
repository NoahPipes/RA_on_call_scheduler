import { buildNights, defaultTermSettings, generate, validate, type EngineInput } from '@ra/engine';
import { describe, expect, it } from 'vitest';
import { buildIcs } from '@/lib/export/ics';
import { describeShift, hoursFor, nightNote } from '@/lib/schedule/notes';
import { classify, outcomesByRa, totals } from '@/lib/schedule/outcomes';
import { templates } from '@/lib/email-templates';

const hours = { shiftHours: '8pm–8am', finalsShiftHours: '5pm–8am' };

describe('shift notes (finals week, two-RA nights)', () => {
  const nights = buildNights({
    ...defaultTermSettings('2026-12-10', '2026-12-18'),
    finalsRanges: [{ name: 'Finals week', start: '2026-12-14', end: '2026-12-18' }],
  }, [{ date: '2026-12-12', required: 2 }]);
  const night = (d: string) => nights.find((n) => n.date === d);

  it('uses the finals hours on finals nights only', () => {
    expect(hoursFor(night('2026-12-15'), hours)).toBe('5pm–8am');
    expect(hoursFor(night('2026-12-11'), hours)).toBe('8pm–8am');
  });
  it('writes a short note for flagged nights and nothing for ordinary ones', () => {
    expect(nightNote(night('2026-12-15'), hours)).toBe('Finals week: 5pm–8am');
    expect(nightNote(night('2026-12-12'), hours)).toBe('2 RAs');
    expect(nightNote(night('2026-12-11'), hours)).toBeNull();
  });
  it('describes a shift for emails', () => {
    expect(describeShift(night('2026-12-15'), '2026-12-15', hours, ['Maya'])).toBe('Tue Dec 15 (finals week, 5pm–8am; with Maya)');
    expect(describeShift(night('2026-12-12'), '2026-12-12', hours, ['Aaron', 'Maya'])).toBe('Sat Dec 12 (with Aaron and Maya)');
    expect(describeShift(night('2026-12-11'), '2026-12-11', hours)).toBe('Fri Dec 11');
  });
  it('the published-schedule email lists each night line', () => {
    const t = templates.published({ firstName: 'Ana', term: 'Fall', nights: ['Tue Dec 15 (finals week, 5pm–8am)'], url: 'u' }).text;
    expect(t).toContain('  • Tue Dec 15 (finals week, 5pm–8am)');
  });
  it('the calendar file carries a different title and the shift hours on finals nights', () => {
    const ics = buildIcs({
      calendarName: 'Fall',
      nights: ['2026-12-11', '2026-12-15'],
      summary: 'RA on call (night)',
      uidPrefix: 'u',
      stamp: new Date('2026-08-01T00:00:00Z'),
      notes: {
        '2026-12-11': { description: 'On-call shift 8pm–8am.' },
        '2026-12-15': { summary: 'RA on call (finals week, 5pm–8am)', description: 'On-call shift 5pm–8am. Finals week: this shift is longer than usual.' },
      },
    });
    expect(ics).toContain('SUMMARY:RA on call (night)');
    expect(ics).toContain('SUMMARY:RA on call (finals week\\, 5pm–8am)');
    expect(ics).toContain('DESCRIPTION:On-call shift 5pm–8am. Finals week: this shift is longer than usual.');
  });
});

describe('what each RA got', () => {
  const ra = { top: ['2026-09-02'], backup: ['2026-09-03'], blackout: ['2026-09-04'] };
  it('classifies a night as top, backup, neutral or blacked out (blackout wins)', () => {
    expect(classify(ra, '2026-09-02')).toBe('top');
    expect(classify(ra, '2026-09-03')).toBe('backup');
    expect(classify(ra, '2026-09-09')).toBe('neutral');
    expect(classify(ra, '2026-09-04')).toBe('blackout');
    expect(classify({ top: ['x'], backup: [], blackout: ['x'] }, 'x')).toBe('blackout');
  });

  it('summarises each RA and finds the top picks they did not get', () => {
    const nights = buildNights(defaultTermSettings('2026-09-01', '2026-09-07'));
    const input: EngineInput = {
      nights,
      ras: [
        { id: 'a', name: 'Aaron', top: ['2026-09-02', '2026-09-05'], backup: ['2026-09-03'], blackout: ['2026-09-04', '1999-01-01'], rules: [] },
        { id: 'b', name: 'Maya', top: [], backup: [], blackout: [], rules: [] },
      ],
      settings: {} as EngineInput['settings'],
    };
    const assignments = { '2026-09-01': ['b'], '2026-09-02': ['a'], '2026-09-03': ['b'], '2026-09-04': ['a'], '2026-09-05': ['b'], '2026-09-06': ['a'], '2026-09-07': ['b'] };
    const rows = outcomesByRa(input, assignments, (id) => (id === 'a' ? 'Aaron Adams' : 'Maya Brooks'));
    const a = rows.find((r) => r.id === 'a')!;
    expect(a.name).toBe('Aaron Adams');
    expect(a.shifts.map((s) => s.outcome)).toEqual(['top', 'blackout', 'neutral']);
    expect(a.counts).toEqual({ top: 1, backup: 0, neutral: 1, blackout: 1 });
    expect(a.topsRequested).toBe(2);
    expect(a.topsMissed).toEqual(['2026-09-05']);
    expect(a.blackoutsMarked).toBe(1); // the date outside the term doesn't count
    expect(rows.find((r) => r.id === 'b')!.counts.neutral).toBe(4);
    expect(totals(rows)).toMatchObject({ shifts: 7, top: 1, blackout: 1, neutral: 5, topsRequested: 2 });
  });

  it('in a generated schedule nobody works a blacked-out night', () => {
    const nights = buildNights(defaultTermSettings('2026-09-01', '2026-09-28'));
    const dates = nights.map((n) => n.date);
    const input: EngineInput = {
      nights,
      ras: Array.from({ length: 7 }, (_, i) => ({ id: `r${i}`, name: `R${i}`, top: dates.filter((_, j) => j % 7 === i), backup: [], blackout: dates.filter((_, j) => j % 7 === (i + 3) % 7).slice(0, 2), rules: [] })),
      settings: { ...defaultSettings(), maxRuns: 8, timeBudgetMs: 5000, seed: 1 } as EngineInput['settings'],
    };
    const out = generate(input);
    const s = out.schedules[0]!;
    expect(validate(input, s.assignments)).toEqual([]);
    expect(totals(outcomesByRa(input, s.assignments)).blackout).toBe(0);
  });
});

function defaultSettings() {
  return {
    minGapDays: 2, weekendQuota: 'auto', timeBudgetMs: 5000, maxRuns: 8, shortlistPct: 0.05, shortlistMin: 10, poolMax: 500, diversityMinFraction: 0.1, extraShiftPins: [],
    weights: { topPick: 10, backup: 4, neutral: -2, fairness: -5, tightSpacing: -1, tightSpacingDays: 2, clumping: -1, clumpWindowDays: 7, clumpMinShifts: 3, commentMultiplier: 6, ruleMetAt: 0.75, ruleMissedBelow: 0.25 },
    construction: { topScarcityWeight: 1, eligibilityWeight: 2, weekendBump: 0.15, noise: 0.35, backtrackLimit: 20, quotaNoise: 2 },
    localSearch: { maxNoImprove: 300, maxMoves: 3000, initialTemperature: 3, coolingRate: 0.997 },
  };
}
