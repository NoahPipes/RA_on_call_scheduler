/**
 * iCalendar (.ics) for "Add to calendar". Each on-call shift is a real, timed
 * event (e.g. 8pm to 8am the next morning; finals week is longer), stored as an
 * exact UTC instant so Outlook, Google and Apple Calendar all show it at the
 * right local time, daylight saving included.
 */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const compact = (d: string) => d.replace(/-/g, '');
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export type IcsEvent = {
  /** The date the shift starts (used for a stable event id). */
  date: string;
  summary: string;
  description?: string;
  start: Date;
  end: Date;
};

/** RFC 5545 asks for lines of at most 75 bytes; longer ones are folded onto continuation lines. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join('\r\n ');
}

export function buildIcs(opts: { calendarName: string; events: IcsEvent[]; uidPrefix: string; timeZone?: string; stamp?: Date }): string {
  const stamp = utc(opts.stamp ?? new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RA On-Call Scheduler//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(opts.calendarName)}`,
    ...(opts.timeZone ? [`X-WR-TIMEZONE:${opts.timeZone}`] : []),
  ];
  for (const e of [...opts.events].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${opts.uidPrefix}-${compact(e.date)}@ra-oncall`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${utc(e.start)}`,
      `DTEND:${utc(e.end)}`,
      `SUMMARY:${esc(e.summary)}`,
      ...(e.description ? [`DESCRIPTION:${esc(e.description)}`] : []),
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  // RFC 5545: CRLF line endings.
  return lines.map(fold).join('\r\n') + '\r\n';
}
