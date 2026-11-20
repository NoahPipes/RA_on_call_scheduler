import { generate, validate } from '@ra/engine';
import { describe, expect, it } from 'vitest';
import { buildEngineInput, nightsOf, submissionsOpen, termSettingsOf, type TermRow } from '@/lib/term/settings';

const term: TermRow = {
  id: 't',
  name: 'Fall',
  start_date: '2026-08-24',
  end_date: '2026-12-13',
  submission_deadline: '2026-08-20T23:59:00Z',
  status: 'collecting',
  settings: { minGapDays: 3, generator: { weights: { topPick: 12 } } },
  is_sandbox: false,
};

describe('term settings', () => {
  it('fills missing settings from defaults; date columns win', () => {
    const s = termSettingsOf({ ...term, settings: { ...(term.settings as object), startDate: '1999-01-01' } });
    expect(s.startDate).toBe('2026-08-24');
    expect(s.minGapDays).toBe(3);
    expect(s.blackoutMin).toBe(10);
    expect(s.generator.weights.topPick).toBe(12);
    expect(s.generator.weights.backup).toBe(4);
  });
  it('builds nights with overrides (excluded, 2-RA, weekend, locks)', () => {
    const nights = nightsOf(term, [
      { date: '2026-11-26', required_count: 0, is_weekend: null, locked_user_ids: [], forbidden_user_ids: [] },
      { date: '2026-08-27', required_count: 2, is_weekend: null, locked_user_ids: ['a'], forbidden_user_ids: [] },
      { date: '2026-08-30', required_count: null, is_weekend: true, locked_user_ids: [], forbidden_user_ids: [] },
    ]);
    expect(nights).toHaveLength(111);
    expect(nights.find((n) => n.date === '2026-08-27')).toMatchObject({ required: 2, lockedRaIds: ['a'] });
    expect(nights.find((n) => n.date === '2026-08-30')!.isWeekend).toBe(true);
  });
  it('knows when submissions are open', () => {
    expect(submissionsOpen(term, new Date('2026-08-19'))).toBe(true);
    expect(submissionsOpen(term, new Date('2026-08-21'))).toBe(false);
    expect(submissionsOpen({ ...term, status: 'generating' }, new Date('2026-08-19'))).toBe(false);
    expect(submissionsOpen({ ...term, submission_deadline: null })).toBe(true);
  });
  it('produces an engine input the engine can schedule', () => {
    const members = Array.from({ length: 16 }, (_, i) => ({ id: `u${i}`, name: `U${i}`, top: [], backup: [], blackout: [], rules: [] }));
    const input = buildEngineInput({ ...term, settings: {} }, [{ date: '2026-09-01', required_count: null, is_weekend: null, locked_user_ids: ['u3', 'ghost'], forbidden_user_ids: [] }], members, 7);
    expect(input.nights.find((n) => n.date === '2026-09-01')!.lockedRaIds).toEqual(['u3']);
    input.settings.maxRuns = 5;
    const out = generate(input);
    expect(out.feasibility.ok).toBe(true);
    expect(validate(input, out.schedules[0]!.assignments)).toEqual([]);
  });
});
