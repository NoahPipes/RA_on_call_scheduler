/**
 * Base score (spec section 5.4). The per-RA pieces are computed by one shared
 * function so the fast incremental scorer used in local search and the
 * public scoreSchedule() can never disagree.
 */
import { dayNumber } from './dates.js';
import type { Assignments, EngineInput, RaStats, ScoreBreakdown, Weights } from './types.js';

/** Number of pairs of shifts exactly `k` days apart. `days` must be sorted. */
export function countTightPairs(days: readonly number[], k: number): number {
  let pairs = 0;
  for (let i = 0; i < days.length; i++) {
    for (let j = i + 1; j < days.length && days[j]! - days[i]! <= k; j++) {
      if (days[j]! - days[i]! === k) pairs++;
    }
  }
  return pairs;
}

/** True if some window of `windowDays` consecutive days holds `minShifts` or more shifts. */
export function isClumped(days: readonly number[], windowDays: number, minShifts: number): boolean {
  if (minShifts <= 0) return days.length > 0;
  for (let i = 0; i + minShifts - 1 < days.length; i++) {
    if (days[i + minShifts - 1]! - days[i]! < windowDays) return true;
  }
  return false;
}

export type RaCounts = { tops: number; backups: number; neutrals: number; tightPairs: number; clumped: boolean };

/** Everything in the base score that depends on a single RA (i.e. all but fairness). */
export function raLocalScore(c: RaCounts, w: Weights): number {
  return (
    c.tops * w.topPick +
    c.backups * w.backup +
    c.neutrals * w.neutral +
    c.tightPairs * w.tightSpacing +
    (c.clumped ? w.clumping : 0)
  );
}

export function fairnessPenalty(tops: ArrayLike<number>, w: Weights): number {
  if (tops.length === 0) return 0;
  let mn = Infinity;
  let mx = -Infinity;
  for (let i = 0; i < tops.length; i++) {
    const t = tops[i]!;
    if (t < mn) mn = t;
    if (t > mx) mx = t;
  }
  return w.fairness * (mx - mn);
}

/** Full, from-scratch score of any schedule (generated or hand-edited). */
export function scoreSchedule(
  input: EngineInput,
  assignments: Assignments,
): { breakdown: ScoreBreakdown; perRa: Record<string, RaStats> } {
  const w = input.settings.weights;
  const weekendByDate = new Map(input.nights.map((n) => [n.date, n.isWeekend]));
  let T = 0;
  for (const n of input.nights) T += n.required;
  const R = input.ras.length;
  const tMin = R ? Math.floor(T / R) : 0;
  const tMax = R ? Math.ceil(T / R) : 0;

  const datesByRa = new Map<string, string[]>(input.ras.map((r) => [r.id, []]));
  for (const [date, ids] of Object.entries(assignments)) {
    if (!weekendByDate.has(date)) continue;
    for (const id of ids) datesByRa.get(id)?.push(date);
  }

  const perRa: Record<string, RaStats> = {};
  const breakdown: ScoreBreakdown = { topPick: 0, backup: 0, neutral: 0, fairness: 0, tightSpacing: 0, clumping: 0, total: 0 };
  const topsArr: number[] = [];
  for (const ra of input.ras) {
    const dates = datesByRa.get(ra.id)!.sort();
    const top = new Set(ra.top);
    const backup = new Set(ra.backup);
    let tops = 0;
    let backups = 0;
    let neutrals = 0;
    let wk = 0;
    for (const d of dates) {
      if (top.has(d)) tops++;
      else if (backup.has(d)) backups++;
      else neutrals++;
      if (weekendByDate.get(d)) wk++;
    }
    const days = dates.map(dayNumber);
    const tightPairs = countTightPairs(days, w.tightSpacingDays);
    const clumped = isClumped(days, w.clumpWindowDays, w.clumpMinShifts);
    perRa[ra.id] = {
      shifts: dates.length,
      weekendShifts: wk,
      weekdayShifts: dates.length - wk,
      topsGranted: tops,
      backupsGranted: backups,
      neutrals,
      topsRequested: ra.top.filter((d) => weekendByDate.has(d)).length,
      tightPairs,
      clumped,
      extraShift: tMax > tMin && dates.length === tMax,
    };
    breakdown.topPick += tops * w.topPick;
    breakdown.backup += backups * w.backup;
    breakdown.neutral += neutrals * w.neutral;
    breakdown.tightSpacing += tightPairs * w.tightSpacing;
    breakdown.clumping += clumped ? w.clumping : 0;
    topsArr.push(tops);
  }
  breakdown.fairness = fairnessPenalty(topsArr, w);
  breakdown.total =
    breakdown.topPick + breakdown.backup + breakdown.neutral + breakdown.fairness + breakdown.tightSpacing + breakdown.clumping;
  return { breakdown, perRa };
}
