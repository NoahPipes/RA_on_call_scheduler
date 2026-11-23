/**
 * iCalendar (.ics) for "Add to calendar" (spec 7.1). Each on-call night is an
 * all-day event on the date it starts, so it shows correctly in any time zone.
 */
import { addDays } from '@ra/engine';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const compact = (d: string) => d.replace(/-/g, '');

export function buildIcs(opts: {
  calendarName: string;
  nights: string[];
  summary: string;
  uidPrefix: string;
  stamp?: Date;
  /** Optional per-night extras: a different title and a description (shift hours, partner...). */
  notes?: Record<string, { summary?: string; description?: string }>;
}): string {
  const stamp = (opts.stamp ?? new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RA On-Call Scheduler//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(opts.calendarName)}`,
  ];
  for (const d of [...opts.nights].sort()) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${opts.uidPrefix}-${compact(d)}@ra-oncall`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(d)}`,
      `DTEND;VALUE=DATE:${compact(addDays(d, 1))}`,
      `SUMMARY:${esc(opts.notes?.[d]?.summary ?? opts.summary)}`,
      ...(opts.notes?.[d]?.description ? [`DESCRIPTION:${esc(opts.notes[d]!.description!)}`] : []),
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  // RFC 5545: CRLF line endings.
  return lines.join('\r\n') + '\r\n';
}
