import { parseShiftHours } from '@/lib/schedule/hours';
import { describe, expect, it } from 'vitest';
import { scheduleCsv } from '@/lib/export/csv';
import { buildIcs } from '@/lib/export/ics';
import { templates } from '@/lib/email-templates';

describe('exports', () => {
  it('builds a valid timed .ics with CRLF line endings, sorted by time, with escaped text', () => {
    const ics = buildIcs({
      calendarName: 'Fall; 2026, on call',
      uidPrefix: 'u1',
      timeZone: 'America/Chicago',
      stamp: new Date('2026-08-01T00:00:00Z'),
      events: [
        { date: '2026-10-31', summary: 'RA on call (night)', start: new Date('2026-11-01T01:00:00Z'), end: new Date('2026-11-01T14:00:00Z') },
        { date: '2026-09-02', summary: 'RA on call; (night)', description: 'On-call shift 8pm–8am.', start: new Date('2026-09-03T01:00:00Z'), end: new Date('2026-09-03T13:00:00Z') },
      ],
    });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART:20260903T010000Z\r\nDTEND:20260903T130000Z');
    expect(ics).toContain('DTSTART:20261101T010000Z\r\nDTEND:20261101T140000Z');
    expect(ics).not.toContain('VALUE=DATE'); // no all-day events
    expect(ics).toContain('X-WR-CALNAME:Fall\\; 2026\\, on call');
    expect(ics).toContain('SUMMARY:RA on call\\; (night)');
    expect(ics).toContain('X-WR-TIMEZONE:America/Chicago');
    expect(ics.indexOf('20260903T010000Z')).toBeLessThan(ics.indexOf('20261101T010000Z'));
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
  it('folds long lines instead of exceeding 75 bytes', () => {
    const ics = buildIcs({
      calendarName: 'x', uidPrefix: 'u', stamp: new Date('2026-08-01T00:00:00Z'),
      events: [{ date: '2026-09-02', summary: 'A'.repeat(200), start: new Date('2026-09-03T01:00:00Z'), end: new Date('2026-09-03T13:00:00Z') }],
    });
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(ics.replace(/\r\n /g, '')).toContain(`SUMMARY:${'A'.repeat(200)}`);
  });
  it('builds a CSV with escaping', () => {
    const csv = scheduleCsv(
      [{ date: '2026-08-27', required: 2, isWeekend: true, lockedRaIds: [], forbiddenRaIds: [] }],
      { '2026-08-27': ['a', 'b'] },
      (id) => (id === 'a' ? 'Adams, Aaron' : 'Maya'),
    );
    expect(csv).toBe('Date,Weekday,Weekend,RAs on call\n2026-08-27,Thursday,yes,"Adams, Aaron; Maya"\n');
  });
  it('CSV with shift info carries hours, finals flag and local start/end', () => {
    const nights = [
      { date: '2026-12-13', required: 1, isWeekend: false, lockedRaIds: [], forbiddenRaIds: [] },
      { date: '2026-12-14', required: 1, isWeekend: false, finals: true, lockedRaIds: [], forbiddenRaIds: [] },
    ];
    const csv = scheduleCsv(nights, { '2026-12-13': ['a'], '2026-12-14': ['a', 'b'] }, (id) => id.toUpperCase(), {
      usual: { window: parseShiftHours('8pm–8am')!, label: '8pm–8am' },
      finals: { window: parseShiftHours('5pm–8am')!, label: '5pm–8am' },
      timeZone: 'America/Chicago',
    }, (id) => `${id}@x.test`).split('\n');
    expect(csv[0]).toBe('Date,Weekday,Weekend,RAs on call,Finals week,Shift hours,Shift start (local),Shift end (local),Time zone,Number of RAs,RA emails');
    expect(csv[1]).toBe('2026-12-13,Sunday,no,A,no,8pm–8am,2026-12-13 20:00,2026-12-14 08:00,America/Chicago,1,a@x.test');
    expect(csv[2]).toBe('2026-12-14,Monday,no,A; B,yes,5pm–8am,2026-12-14 17:00,2026-12-15 08:00,America/Chicago,2,a@x.test; b@x.test');
  });
  it('REQUEST calendars carry organizer, attendee and per-event ids', () => {
    const ics = buildIcs({
      calendarName: 'x', uidPrefix: 'u', method: 'REQUEST', stamp: new Date('2026-08-01T00:00:00Z'),
      events: [{
        date: '2027-01-19', uid: 'e1@ra-oncall', summary: 'Hatch RAOC - Hannah Jensen',
        start: new Date('2027-01-20T02:00:00Z'), end: new Date('2027-01-20T14:00:00Z'),
        organizer: { name: 'Noah Pipes', email: 'noahpipes@missouri.edu' },
        attendees: [{ name: 'Hannah Jensen', email: 'hannah@missouri.edu' }],
      }],
    });
    const unfolded = ics.replace(/\r\n /g, '');
    expect(ics).toContain('METHOD:REQUEST');
    expect(ics).toContain('UID:e1@ra-oncall');
    expect(unfolded).toContain('ORGANIZER;CN="Noah Pipes":mailto:noahpipes@missouri.edu');
    expect(unfolded).toContain('ATTENDEE;CN="Hannah Jensen";ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:hannah@missouri.edu');
    expect(ics).toContain('SEQUENCE:0');
    // The plain calendar never writes invite lines.
    expect(buildIcs({ calendarName: 'x', uidPrefix: 'u', events: [{ date: '2027-01-19', summary: 's', start: new Date(), end: new Date(), attendees: [{ name: 'a', email: 'a@b.co' }] }] })).not.toContain('ATTENDEE');
  });
  it('email templates say what the spec asks', () => {
    expect(templates.invite({ firstName: 'Ana', term: 'Fall', deadline: 'Friday', url: 'u' }).text).toContain("You've been added to the on-call scheduler for Fall");
    expect(templates.published({ firstName: 'Ana', term: 'Fall', nights: ['Sat Oct 31'], url: 'u' }).text).toContain('Sat Oct 31');
  });
});
