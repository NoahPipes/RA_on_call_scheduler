import { WEEKDAY_NAMES, weekdayOf, type Assignments, type Night } from '@ra/engine';

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per night: date, weekday, weekend?, RA name(s). */
export function scheduleCsv(nights: Night[], assignments: Assignments, nameOf: (id: string) => string): string {
  const rows = [['Date', 'Weekday', 'Weekend', 'RAs on call']];
  for (const n of nights) {
    rows.push([n.date, WEEKDAY_NAMES[weekdayOf(n.date)], n.isWeekend ? 'yes' : 'no', (assignments[n.date] ?? []).map(nameOf).join('; ')]);
  }
  return rows.map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
