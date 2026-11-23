import { NextResponse, type NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/current';
import { buildIcs, type IcsEvent } from '@/lib/export/ics';
import { DEFAULT_FINALS_SHIFT_HOURS, DEFAULT_SHIFT_HOURS, DEFAULT_TIME_ZONE, isValidTimeZone, parseShiftHours, shiftInstants } from '@/lib/schedule/hours';
import { loadEmails } from '@/lib/export/emails';
import { loadScheduleForView } from '@/lib/schedule/published';
import { createClient } from '@/lib/supabase/server';
import { termSettingsOf } from '@/lib/term/settings';

/** The whole schedule as one calendar: one timed event per night listing who is on call. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ termId: string }> }) {
  await requireAdmin();
  const { termId } = await params;
  const db = await createClient();
  const view = await loadScheduleForView(db, termId, request.nextUrl.searchParams.get('schedule') ?? undefined);
  if (!view?.schedule) return new NextResponse('No schedule to export.', { status: 404 });
  const settings = termSettingsOf(view.term);
  const envZone = process.env.APP_TIMEZONE;
  const timeZone = envZone && isValidTimeZone(envZone) ? envZone : DEFAULT_TIME_ZONE;
  const usual = parseShiftHours(settings.shiftHours) ?? parseShiftHours(DEFAULT_SHIFT_HOURS)!;
  const finals = parseShiftHours(settings.finalsShiftHours) ?? parseShiftHours(DEFAULT_FINALS_SHIFT_HOURS)!;
  const emailOf = await loadEmails(db, view.schedule.assignments, (id) => view.names[id] ?? 'RA');
  const events: IcsEvent[] = [];
  for (const night of view.nights) {
    const ids = view.schedule.assignments[night.date] ?? [];
    if (ids.length === 0) continue;
    const names = ids.map((id) => view.names[id] ?? 'RA');
    const hours = night.finals ? settings.finalsShiftHours : settings.shiftHours;
    const { start, end } = shiftInstants(night.date, night.finals ? finals : usual, timeZone);
    events.push({
      date: night.date,
      summary: `RA on call: ${names.join(' & ')}${night.finals ? ' (finals week)' : ''}`,
      description: [`On-call shift ${hours}.`, `On call: ${ids.map((id, i) => `${names[i]} <${emailOf(id)}>`).join(', ')}.`, night.finals ? 'Finals week: this shift is longer than usual.' : ''].filter(Boolean).join(' '),
      start,
      end,
    });
  }
  const ics = buildIcs({ calendarName: `${view.term.name} RA on-call schedule`, events, uidPrefix: `${view.schedule.id}-all`, timeZone });
  const file = `${view.term.name}-full-schedule`.replace(/[^\w-]+/g, '-');
  return new NextResponse(ics, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="${file}.ics"` },
  });
}
