/**
 * What each RA got in a schedule: for every night they work, was it one of their
 * top picks, a backup, a neutral night, or (breaking a hard rule) a night they
 * blacked out? Pure, so the Results page and the tests share it.
 */
import type { Assignments, EngineInput, ISODate, RaInput } from '@ra/engine';

export type Outcome = 'top' | 'backup' | 'neutral' | 'blackout';

export const OUTCOME_ORDER: Outcome[] = ['top', 'backup', 'neutral', 'blackout'];
export const OUTCOME_LABEL: Record<Outcome, string> = { top: 'Top pick', backup: 'Backup', neutral: 'Neutral', blackout: 'Blacked out' };

export function classify(ra: Pick<RaInput, 'top' | 'backup' | 'blackout'>, date: ISODate): Outcome {
  if (ra.blackout.includes(date)) return 'blackout';
  if (ra.top.includes(date)) return 'top';
  if (ra.backup.includes(date)) return 'backup';
  return 'neutral';
}

export type RaOutcome = {
  id: string;
  name: string;
  shifts: { date: ISODate; outcome: Outcome }[];
  counts: Record<Outcome, number>;
  topsRequested: number;
  /** Top picks this RA did not get (nights that exist in the term). */
  topsMissed: ISODate[];
  blackoutsMarked: number;
};

export function outcomesByRa(input: EngineInput, assignments: Assignments, nameOf: (id: string) => string = (id) => id): RaOutcome[] {
  const valid = new Set(input.nights.map((n) => n.date));
  return input.ras
    .map((ra) => {
      const dates = Object.entries(assignments)
        .filter(([d, ids]) => valid.has(d) && ids.includes(ra.id))
        .map(([d]) => d)
        .sort();
      const shifts = dates.map((date) => ({ date, outcome: classify(ra, date) }));
      const counts: Record<Outcome, number> = { top: 0, backup: 0, neutral: 0, blackout: 0 };
      for (const s of shifts) counts[s.outcome]++;
      const tops = ra.top.filter((d) => valid.has(d));
      const worked = new Set(dates);
      return {
        id: ra.id,
        name: nameOf(ra.id),
        shifts,
        counts,
        topsRequested: tops.length,
        topsMissed: tops.filter((d) => !worked.has(d)).sort(),
        blackoutsMarked: ra.blackout.filter((d) => valid.has(d)).length,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function totals(rows: RaOutcome[]): Record<Outcome, number> & { shifts: number; topsRequested: number } {
  const t = { top: 0, backup: 0, neutral: 0, blackout: 0, shifts: 0, topsRequested: 0 };
  for (const r of rows) {
    for (const o of OUTCOME_ORDER) t[o] += r.counts[o];
    t.shifts += r.shifts.length;
    t.topsRequested += r.topsRequested;
  }
  return t;
}
