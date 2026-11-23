import { describe, expect, it } from 'vitest';
import { generate, ScheduleGenerator, scoreComments, scoreSchedule } from '../src/index';
import { makeInput } from './fixtures';

describe('live statistics while generating', () => {
  const input = makeInput({ ras: 16, settings: { maxRuns: 60, seed: 3 } });
  input.ras[0]!.rules = [{ type: 'prefer_weekday', weekdays: [1], strength: 3 }];
  input.ras[1]!.rules = [{ type: 'spread_out', strength: 2 }];

  it('is empty before anything is found, then fills in', () => {
    const g = new ScheduleGenerator(input);
    expect(g.progress.live).toBeNull();
    g.step(1);
    expect(g.progress.live).not.toBeNull();
    expect(g.progress.validRuns).toBe(g.progress.runs - g.progress.failedRuns);
  });

  it('the best score is the real score (base + comments) and matches the final Results ranking', () => {
    const g = new ScheduleGenerator(input);
    while (g.step(1_000)) { /* run to the end */ }
    const live = g.progress.live!;
    const top = g.result().schedules[0]!;
    expect(live.bestTotal).toBeCloseTo(top.totalScore, 6);
    expect(live.bestBase).toBeCloseTo(top.baseScore, 6);
    expect(live.bestComment).toBeCloseTo(top.commentScore, 6);
    // …and those equal a from-scratch score of that very schedule.
    expect(scoreSchedule(input, top.assignments).breakdown.total).toBeCloseTo(live.bestBase, 6);
    expect(scoreComments(input, top.assignments).commentScore).toBeCloseTo(live.bestComment, 6);
    expect(live.shortlistSize).toBe(g.result().schedules.length);
  });

  it('reports counts, pool spread and a best-score history that never goes down', () => {
    const g = new ScheduleGenerator(input);
    while (g.step(1_000)) { /* run */ }
    const p = g.progress;
    const live = p.live!;
    expect(p.accepted + p.rejected).toBe(p.validRuns);
    expect(p.accepted).toBeGreaterThan(0);
    expect(live.poolMax).toBeGreaterThanOrEqual(live.poolMedian);
    expect(live.poolMedian).toBeGreaterThanOrEqual(live.poolMin);
    expect(live.bestBaseInPool).toBe(p.bestScore);
    expect(live.history.length).toBeGreaterThan(0);
    for (let i = 1; i < live.history.length; i++) {
      expect(live.history[i]!.best).toBeGreaterThan(live.history[i - 1]!.best);
      expect(live.history[i]!.runs).toBeGreaterThan(live.history[i - 1]!.runs);
    }
    expect(live.history[live.history.length - 1]!.best).toBe(p.bestScore);
    expect(live.topPct).toBeGreaterThan(0);
    expect(live.topsGranted + live.backups + live.neutrals).toBe(live.shifts);
  });

  it('tracking statistics does not change the schedules found (still deterministic)', () => {
    expect(generate(input).schedules).toEqual(generate(input).schedules);
  });
});
