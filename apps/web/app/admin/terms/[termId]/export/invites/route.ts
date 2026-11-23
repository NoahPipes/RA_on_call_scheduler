import { NextResponse, type NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/current';
import { loadEmails } from '@/lib/export/emails';
import { buildIcs, type IcsEvent } from '@/lib/export/ics';
import { DEFAULT_FINALS_SHIFT_HOURS, DEFAULT_SHIFT_HOURS, DEFAULT_TIME_ZONE, isValidTimeZone, parseShiftHours, shiftInstants } from '@/lib/schedule/hours';
import { loadScheduleForView } from '@/lib/schedule/published';
import { createClient } from '@/lib/supabase/server';
import { termSettingsOf } from '@/lib/term/settings';

const EMAIL = /^[^\s@<>:;,"]+@[^\s@<>:;,"]+\.[^\s@<>:;,"]+$/;

/**
 * Meeting-invitation calendar for Outlook: one event per RA per shift, with the admin
 * as organizer and the RA as attendee. Importing it into Outlook Desktop makes the
 * events meetings, so "Send" / "Send Update" emails the invitations.
 * RAs with placeholder (@sim.invalid) addresses are left out so nothing bounces.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ termId: string }> }) {
  const admin = await requireAdmin();
  const { termId } = await params;
  const sp = request.nextUrl.searchParams;
  const organizerEmail = (sp.get('organizer') ?? '').trim() || admin.email;
  if (!EMAIL.test(organizerEmail)) return new NextResponse('The organizer needs to be a valid email address.', { status: 400 });
  const organizerName = organizerEmail.toLowerCase() === admin.email.toLowerCase() ? `${admin.firstName} ${admin.lastName}`.trim() || organizerEmail : organizerEmail;
  const title = (sp.get('title') ?? '').trim().slice(0, 60) || 'RA on call';

  const db = await createClient();
  const view = await loadScheduleForView(db, termId, sp.get('schedule') ?? undefined);
  if (!view?.schedule) return new NextResponse('No schedule to export.', { status: 404 });
  const settings = termSettingsOf(view.term);
  const envZone = process.env.APP_TIMEZONE;
  const timeZone = envZone && isValidTimeZone(envZone) ? envZone : DEFAULT_TIME_ZONE;
  const usual = parseShiftHours(settings.shiftHours) ?? parseShiftHours(DEFAULT_SHIFT_HOURS)!;
  const finals = parseShiftHours(settings.finalsShiftHours) ?? parseShiftHours(DEFAULT_FINALS_SHIFT_HOURS)!;
  const nameOf = (id: string) => view.names[id] ?? 'RA';
  const emailOf = await loadEmails(db, view.schedule.assignments, nameOf);

  const events: IcsEvent[] = [];
  const skipped = new Set<string>();
  for (const night of view.nights) {
    const ids = view.schedule.assignments[night.date] ?? [];
    const hours = night.finals ? settings.finalsShiftHours : settings.shiftHours;
    const { start, end } = shiftInstants(night.date, night.finals ? finals : usual, timeZone);
    for (const id of ids) {
      const email = emailOf(id);
      if (!EMAIL.test(email) || email.toLowerCase().endsWith('@sim.invalid')) {
        skipped.add(nameOf(id));
        continue;
      }
      const partners = ids.filter((x) => x !== id).map(nameOf);
      events.push({
        date: night.date,
        uid: `${view.schedule.id}-${id}-${night.date.replace(/-/g, '')}@ra-oncall`,
        summary: `${title} - ${nameOf(id)}${night.finals ? ' (finals week)' : ''}`,
        description: [`On-call shift ${hours}.`, night.finals ? 'Finals week: this shift is longer than usual.' : '', partners.length ? `Also on call: ${partners.join(', ')}.` : ''].filter(Boolean).join(' '),
        start,
        end,
        organizer: { name: organizerName, email: organizerEmail },
        attendees: [{ name: nameOf(id), email }],
      });
    }
  }
  const ics = buildIcs({ calendarName: `${view.term.name} ${title} invitations`, events, uidPrefix: `${view.schedule.id}-inv`, timeZone, method: 'REQUEST' });
  const file = `${view.term.name}-invitations`.replace(/[^\w-]+/g, '-');
  return new NextResponse(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8; method=REQUEST',
      'Content-Disposition': `attachment; filename="${file}.ics"`,
      'X-Skipped-Placeholder-Emails': [...skipped].join('; ') || 'none',
    },
  });
}
