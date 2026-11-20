import { dayNumber, preflight, weekdayOf } from '@ra/engine';
import { describe, expect, it } from 'vitest';
import { simulate } from '../src/index.js';

describe('simulate: fake RAs', () => {
  it('is deterministic for a seed', () => {
    const a = simulate({ ras: 16, seed: 42, contention: 0.6 });
    const b = simulate({ ras: 16, seed: 42, contention: 0.6 });
    expect(a.input).toEqual(b.input);
    expect(simulate({ ras: 16, seed: 43, contention: 0.6 }).input).not.toEqual(a.input);
  });

  for (const ras of [8, 12, 16, 17, 24]) {
    for (const contention of [0, 0.5, 1]) {
      for (const weeks of [10, 16]) {
        it(`${ras} RAs, contention ${contention}, ${weeks} weeks: every fake submission passes form validation`, () => {
          const sim = simulate({ ras, seed: ras * 7 + weeks, contention, weeks });
          for (const r of sim.ras) expect(r.check.errors, `${r.firstName}: ${r.check.errors.join(' ')}`).toEqual([]);
          expect(preflight(sim.input).problems).toEqual([]);
        });
      }
    }
  }

  it('uses the fixed name list, starting with Aaron, and undeliverable emails', () => {
    const sim = simulate({ ras: 3, seed: 1, contention: 0 });
    expect(sim.ras.map((r) => r.firstName)).toEqual(['Aaron', 'Maya', 'Jordan']);
    for (const r of sim.ras) expect(r.email).toMatch(/@sim\.invalid$/);
  });

  it('comments name real fake RAs and real term dates', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const sim = simulate({ ras: 16, seed, contention: 0.5, knobs: { extraCommentProb: 1 } });
      const ids = new Set(sim.ras.map((r) => r.id));
      const dates = new Set(sim.nights.map((n) => n.date));
      for (const ra of sim.ras) {
        for (const rule of ra.intendedRules) {
          if ('otherRaId' in rule) {
            expect(ids.has(rule.otherRaId)).toBe(true);
            expect(rule.otherRaId).not.toBe(ra.id);
            const name = sim.ras.find((r) => r.id === rule.otherRaId)!.firstName;
            expect(ra.comment).toContain(name);
          }
          if (rule.type === 'avoid_period') {
            expect(dates.has(rule.start)).toBe(true);
            expect(dates.has(rule.end)).toBe(true);
          }
        }
        expect((ra.comment ?? '').length).toBeLessThanOrEqual(500);
      }
    }
  });

  it('can leave rules off the engine input', () => {
    const sim = simulate({ ras: 16, seed: 3, contention: 0.5, attachRules: false });
    expect(sim.input.ras.every((r) => r.rules.length === 0)).toBe(true);
    expect(sim.ras.some((r) => r.intendedRules.length > 0)).toBe(true);
  });

  it('blackouts stay within the allowed range and come partly in blocks', () => {
    const sim = simulate({ ras: 16, seed: 9, contention: 0.5 });
    let withBlock = 0;
    for (const r of sim.ras) {
      const b = r.submission.blackout;
      expect(b.length).toBeGreaterThanOrEqual(10);
      expect(b.length).toBeLessThanOrEqual(20);
      const days = b.map(dayNumber);
      if (days.some((d, i) => days[i + 2] === d + 2)) withBlock++;
    }
    expect(withBlock).toBeGreaterThan(12);
  });

  it('includes Halloween and Thanksgiving Eve as hot nights', () => {
    const sim = simulate({ ras: 16, seed: 1, contention: 0.5 });
    expect(sim.hotNights).toEqual(expect.arrayContaining(['2026-10-31', '2026-11-25']));
  });

  it('rejects bad options', () => {
    expect(() => simulate({ ras: 16, seed: 1, contention: 1.5 })).toThrow(/contention/);
    expect(() => simulate({ ras: 0, seed: 1, contention: 0.5 })).toThrow(/ras/);
  });
});

describe('personas shape top picks', () => {
  /** Share of an RA type's top picks matching a predicate, over many seeds. */
  function share(persona: string, pred: (date: string, idx: number, n: number, ra: any, sim: any) => boolean) {
    let hit = 0;
    let total = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const sim = simulate({ ras: 18, seed, contention: 0 });
      const idx = new Map(sim.nights.map((n, i) => [n.date, i]));
      for (const ra of sim.ras.filter((r) => r.persona === persona)) {
        for (const d of ra.submission.top) {
          total++;
          if (pred(d, idx.get(d)!, sim.nights.length, ra, sim)) hit++;
        }
      }
    }
    return hit / total;
  }

  it('early birds pick mostly the first third', () => {
    expect(share('early_bird', (_d, i, n) => i < n / 3)).toBeGreaterThan(0.55);
  });
  it('late finishers pick mostly the last third', () => {
    expect(share('late_finisher', (_d, i, n) => i >= (2 * n) / 3)).toBeGreaterThan(0.55);
  });
  it('weekday regulars pick mostly their weekdays (beyond the required weekend picks)', () => {
    expect(share('weekday_regular', (d, _i, _n, ra) => ra.favoriteWeekdays.includes(weekdayOf(d)))).toBeGreaterThan(0.45);
  });
  it('buddies pick nights right after their buddy’s top picks', () => {
    const r = share('buddy', (d, _i, _n, ra, sim) => {
      const buddy = sim.ras.find((x: any) => x.id === ra.buddyId);
      return buddy.submission.top.some((t: string) => dayNumber(d) - dayNumber(t) >= 1 && dayNumber(d) - dayNumber(t) <= 2);
    });
    // Random picking would land ~12% (≈14 of 112 nights follow a buddy's 7 tops); weekend quotas dilute it a bit.
    expect(r).toBeGreaterThan(0.35);
  });
  it('spreaders spread their picks across the term', () => {
    let gaps = 0;
    let n = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const sim = simulate({ ras: 18, seed, contention: 0 });
      for (const ra of sim.ras.filter((r) => r.persona === 'spreader')) {
        const days = ra.submission.top.map(dayNumber).sort((a, b) => a - b);
        // largest gap shouldn't be huge if spread evenly
        gaps += Math.max(...days.slice(1).map((d, i) => d - days[i]!));
        n++;
      }
    }
    expect(gaps / n).toBeLessThan(40);
  });
});

describe('contention', () => {
  /** Average number of RAs wanting the same top-pick night (higher = more competition). */
  function crowding(contention: number) {
    let sum = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const sim = simulate({ ras: 16, seed, contention });
      const counts = new Map<string, number>();
      for (const r of sim.ras) for (const d of r.submission.top) counts.set(d, (counts.get(d) ?? 0) + 1);
      sum += [...counts.values()].reduce((a, b) => a + b * b, 0) / 112;
    }
    return sum / 10;
  }
  it('higher contention concentrates top picks on the same nights', () => {
    const low = crowding(0);
    const mid = crowding(0.5);
    const high = crowding(1);
    expect(mid).toBeGreaterThan(low);
    expect(high).toBeGreaterThan(mid);
  });
});
