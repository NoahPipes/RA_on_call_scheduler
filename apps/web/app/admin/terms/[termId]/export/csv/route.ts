import { NextResponse, type NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/current';
import { scheduleCsv } from '@/lib/export/csv';
import { DEFAULT_FINALS_SHIFT_HOURS, DEFAULT_SHIFT_HOURS, DEFAULT_TIME_ZONE, isValidTimeZone, parseShiftHours } from '@/lib/schedule/hours';
import { loadEmails } from '@/lib/export/emails';
import { loadScheduleForView } from '@/lib/schedule/published';
import { createClient } from '@/lib/supabase/server';
import { termSettingsOf } from '@/lib/term/settings';

export async function GET(request: NextRequest, { params }: { params: Promise<{ termId: string }> }) {
  await requireAdmin();
  const { termId } = await params;
  const db = await createClient();
  const view = await loadScheduleForView(db, termId, request.nextUrl.searchParams.get('schedule') ?? undefined);
  if (!view?.schedule) return new NextResponse('No schedule to export.', { status: 404 });
  const settings = termSettingsOf(view.term);
  const envZone = process.env.APP_TIMEZONE;
  const timeZone = envZone && isValidTimeZone(envZone) ? envZone : DEFAULT_TIME_ZONE;
  const usual = parseShiftHours(settings.shiftHours) ? settings.shiftHours : DEFAULT_SHIFT_HOURS;
  const finals = parseShiftHours(settings.finalsShiftHours) ? settings.finalsShiftHours : DEFAULT_FINALS_SHIFT_HOURS;
  const nameOf = (id: string) => view.names[id] ?? id;
  const emailOf = await loadEmails(db, view.schedule.assignments, nameOf);
  const csv = scheduleCsv(view.nights, view.schedule.assignments, nameOf, {
    usual: { window: parseShiftHours(usual)!, label: usual },
    finals: { window: parseShiftHours(finals)!, label: finals },
    timeZone,
  }, emailOf);
  const file = `${view.term.name}-schedule-${view.schedule.rank}`.replace(/[^\w-]+/g, '-');
  return new NextResponse(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${file}.csv"` } });
}
