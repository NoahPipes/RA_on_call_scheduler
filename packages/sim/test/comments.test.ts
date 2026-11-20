import { generate } from '@ra/engine';
import { describe, expect, it } from 'vitest';
import { buildReport, compareRules, formatReport, ruleKey, simulate } from '../src/index.js';

describe('phase 3 "done when": simulated comments shift rankings in the expected direction', () => {
  it('re-ranking picks schedules that satisfy comments better, at little base-score cost', () => {
    let changed = 0;
    let satWinner = 0;
    let satBaseBest = 0;
    let baseCost = 0;
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    for (const seed of seeds) {
      const sim = simulate({ ras: 16, seed, contention: 0.5, engine: { maxRuns: 120 } });
      const out = generate(sim.input);
      const winner = out.schedules[0]!;
      const baseBest = out.schedules.find((s) => s.baseRank === 1)!;
      const mean = (s: typeof winner) => s.ruleResults.reduce((a, r) => a + r.satisfaction, 0) / s.ruleResults.length;
      expect(winner.commentScore).toBeGreaterThanOrEqual(baseBest.commentScore);
      if (winner.baseRank !== 1) changed++;
      satWinner += mean(winner);
      satBaseBest += mean(baseBest);
      baseCost += baseBest.baseScore - winner.baseScore;
    }
    expect(changed).toBeGreaterThanOrEqual(seeds.length / 2);
    expect(satWinner).toBeGreaterThan(satBaseBest);
    // Day picks stay the main signal: comments cost only a few base points on average.
    expect(baseCost / seeds.length).toBeLessThan(15);
  });

  it('without comment rules nothing is re-ranked', () => {
    const sim = simulate({ ras: 16, seed: 3, contention: 0.5, attachRules: false, engine: { maxRuns: 40 } });
    const out = generate(sim.input);
    expect(out.schedules[0]!.baseRank).toBe(1);
    expect(out.schedules.every((s) => s.commentScore === 0)).toBe(true);
  });

  it('report shows met / partly met / missed and the re-rank effect', () => {
    const sim = simulate({ ras: 16, seed: 2, contention: 0.5, engine: { maxRuns: 60 } });
    const r = buildReport(sim, generate(sim.input));
    expect(r.comments!.met + r.comments!.partial + r.comments!.missed).toBe(r.comments!.rules);
    const text = formatReport(r, { details: true });
    expect(text).toMatch(/Comment rules: +\d+% fully met · \d+% partly met · \d+% missed/);
    expect(text).toMatch(/Comment re-rank: /);
    expect(text).toContain('Rules');
  });
});

describe('parser agreement', () => {
  it('matches rules by meaning, ignoring strength; counts misses and extras', () => {
    const a = compareRules([
      {
        who: 'Aaron',
        intended: [
          { type: 'prefer_weekday', weekdays: [3, 1], strength: 2 },
          { type: 'after_ra', otherRaId: 'x', withinNights: 1, strength: 3 },
          { type: 'note_only', text: 'n' },
        ],
        parsed: [
          { type: 'prefer_weekday', weekdays: [1, 3], strength: 3 },
          { type: 'spread_out', strength: 1 },
        ],
      },
    ]);
    expect(a).toEqual({
      intended: 2,
      recovered: 1,
      strengthMatched: 0,
      extra: 1,
      missedExamples: ['Aaron: after_ra:x:1'],
    });
    expect(ruleKey({ type: 'prefer_period', period: 'early', strength: 1 })).toBe('prefer_period:early');
  });
});
