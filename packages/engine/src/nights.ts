/** Expand term settings + per-night overrides into the engine's night list. */
import { dateRange, dayNumber, weekdayOf } from './dates.js';
import type { NightOverride, TermSettings } from './settings.js';
import type { Night } from './types.js';

export function buildNights(
  term: Pick<TermSettings, 'startDate' | 'endDate' | 'excludedDates' | 'defaultRequired' | 'weekendWeekdays'>,
  overrides: NightOverride[] = [],
): Night[] {
  if (dayNumber(term.endDate) < dayNumber(term.startDate)) {
    throw new Error(`End date ${term.endDate} is before start date ${term.startDate}`);
  }
  const excluded = new Set(term.excludedDates);
  const byDate = new Map(overrides.map((o) => [o.date, o]));
  const weekend = new Set<number>(term.weekendWeekdays);
  const nights: Night[] = [];
  for (const date of dateRange(term.startDate, term.endDate)) {
    const o = byDate.get(date);
    const required = o?.required ?? (excluded.has(date) ? 0 : term.defaultRequired);
    if (required <= 0) continue;
    nights.push({
      date,
      required,
      isWeekend: o?.isWeekend ?? weekend.has(weekdayOf(date)),
      lockedRaIds: [...(o?.lockedRaIds ?? [])],
      forbiddenRaIds: [...(o?.forbiddenRaIds ?? [])],
    });
  }
  return nights;
}
