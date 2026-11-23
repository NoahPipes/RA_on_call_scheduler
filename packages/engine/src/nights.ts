/** Expand term settings + per-night overrides into the engine's night list. */
import { dateRange, dayNumber, weekdayOf } from './dates';
import type { NamedRange, NightOverride, TermSettings } from './settings';
import type { Night } from './types';

type NightTerm = Pick<TermSettings, 'startDate' | 'endDate' | 'excludedDates' | 'defaultRequired' | 'weekendWeekdays'> &
  Partial<Pick<TermSettings, 'breaks' | 'finalsRanges'>>;

const inAny = (ranges: NamedRange[] | undefined, day: number) =>
  (ranges ?? []).some((r) => day >= dayNumber(r.start) && day <= dayNumber(r.end));

export function buildNights(term: NightTerm, overrides: NightOverride[] = []): Night[] {
  if (dayNumber(term.endDate) < dayNumber(term.startDate)) {
    throw new Error(`End date ${term.endDate} is before start date ${term.startDate}`);
  }
  const excluded = new Set(term.excludedDates);
  const byDate = new Map(overrides.map((o) => [o.date, o]));
  const weekend = new Set<number>(term.weekendWeekdays);
  const nights: Night[] = [];
  for (const date of dateRange(term.startDate, term.endDate)) {
    const o = byDate.get(date);
    const day = dayNumber(date);
    const off = excluded.has(date) || inAny(term.breaks, day);
    // A per-night override wins, so the admin can force one night inside a break back in (or out).
    const required = o?.required ?? (off ? 0 : term.defaultRequired);
    if (required <= 0) continue;
    nights.push({
      date,
      required,
      isWeekend: o?.isWeekend ?? weekend.has(weekdayOf(date)),
      lockedRaIds: [...(o?.lockedRaIds ?? [])],
      forbiddenRaIds: [...(o?.forbiddenRaIds ?? [])],
      ...(inAny(term.finalsRanges, day) ? { finals: true } : {}),
    });
  }
  return nights;
}

/** The break (if any) a date falls in, for labelling excluded days on calendars. */
export function breakOn(term: Pick<TermSettings, 'breaks'>, date: string): NamedRange | undefined {
  const d = dayNumber(date);
  return (term.breaks ?? []).find((r) => d >= dayNumber(r.start) && d <= dayNumber(r.end));
}
