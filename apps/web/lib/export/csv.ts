import { addDays, WEEKDAY_NAMES, weekdayOf, type Assignments, type Night } from '@ra/engine';
import type { ShiftWindow } from '@/lib/schedule/hours';

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Shift details, so the CSV carries the same information as the calendar (.ics) file. */
export type CsvShiftInfo = {
  usual: { window: ShiftWindow; label: string };
  finals: { window: ShiftWindow; label: string };
  timeZone: string;
};

/**
 * One row per night: date, weekday, weekend?, RA name(s). With `shifts`, also the
 * finals-week flag, the shift hours and the local start and end of each shift.
 */
export function scheduleCsv(nights: Night[], assignments: Assignments, nameOf: (id: string) => string, shifts?: CsvShiftInfo, emailOf?: (id: string) => string): string {
  const rows: (string | number)[][] = [['Date', 'Weekday', 'Weekend', 'RAs on call']];
  if (shifts) rows[0]!.push('Finals week', 'Shift hours', 'Shift start (local)', 'Shift end (local)', 'Time zone', 'Number of RAs');
  if (emailOf) rows[0]!.push('RA emails');
  for (const n of nights) {
    const ids = assignments[n.date] ?? [];
    const row: (string | number)[] = [n.date, WEEKDAY_NAMES[weekdayOf(n.date)], n.isWeekend ? 'yes' : 'no', ids.map(nameOf).join('; ')];
    if (shifts) {
      const s = n.finals ? shifts.finals : shifts.usual;
      const { start, end, overnight } = s.window;
      row.push(
        n.finals ? 'yes' : 'no',
        s.label,
        `${n.date} ${pad(start.h)}:${pad(start.m)}`,
        `${overnight ? addDays(n.date, 1) : n.date} ${pad(end.h)}:${pad(end.m)}`,
        shifts.timeZone,
        ids.length,
      );
    }
    if (emailOf) row.push(ids.map(emailOf).join('; '));
    rows.push(row);
  }
  return rows.map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
