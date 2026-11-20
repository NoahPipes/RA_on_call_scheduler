import { describe, expect, it } from 'vitest';
import { scheduleCsv } from '@/lib/export/csv';
import { buildIcs } from '@/lib/export/ics';
import { templates } from '@/lib/email-templates';

describe('exports', () => {
  it('builds a valid all-day .ics with CRLF line endings', () => {
    const ics = buildIcs({ calendarName: 'Fall, 2026', nights: ['2026-10-31', '2026-09-02'], summary: 'RA on call', uidPrefix: 'u1', stamp: new Date('2026-08-01T00:00:00Z') });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART;VALUE=DATE:20260902\r\nDTEND;VALUE=DATE:20260903');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261031\r\nDTEND;VALUE=DATE:20261101');
    expect(ics).toContain('X-WR-CALNAME:Fall\\, 2026');
    expect(ics.indexOf('20260902')).toBeLessThan(ics.indexOf('20261031'));
  });
  it('builds a CSV with escaping', () => {
    const csv = scheduleCsv(
      [{ date: '2026-08-27', required: 2, isWeekend: true, lockedRaIds: [], forbiddenRaIds: [] }],
      { '2026-08-27': ['a', 'b'] },
      (id) => (id === 'a' ? 'Adams, Aaron' : 'Maya'),
    );
    expect(csv).toBe('Date,Weekday,Weekend,RAs on call\n2026-08-27,Thursday,yes,"Adams, Aaron; Maya"\n');
  });
  it('email templates say what the spec asks', () => {
    expect(templates.invite({ firstName: 'Ana', term: 'Fall', deadline: 'Friday', url: 'u' }).text).toContain("You've been added to the on-call scheduler for Fall");
    expect(templates.published({ firstName: 'Ana', term: 'Fall', nights: ['2026-10-31'], url: 'u' }).text).toContain('Sat Oct 31');
  });
});
