import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/current';
import { buildIcs } from '@/lib/export/ics';
import { loadScheduleForView, nightsFor } from '@/lib/schedule/published';
import { createClient } from '@/lib/supabase/server';
import { termSettingsOf } from '@/lib/term/settings';

/** My nights as .ics. Admins may pass ?ra=<id>&schedule=<id> to export anyone's. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ termId: string }> }) {
  const user = await requireUser();
  const { termId } = await params;
  const sp = request.nextUrl.searchParams;
  const isAdmin = user.role === 'admin';
  const raId = isAdmin && sp.get('ra') ? sp.get('ra')! : user.id;
  const db = await createClient();
  const view = await loadScheduleForView(db, termId, isAdmin ? (sp.get('schedule') ?? undefined) : undefined);
  if (!view?.schedule) return new NextResponse('No published schedule.', { status: 404 });
  const name = view.names[raId] ?? 'RA';
  const settings = termSettingsOf(view.term);
  const nights = nightsFor(view.schedule.assignments, raId);
  const byDate = new Map(view.nights.map((n) => [n.date, n]));
  const notes: Record<string, { summary: string; description: string }> = {};
  for (const d of nights) {
    const night = byDate.get(d);
    const partners = (view.schedule.assignments[d] ?? []).filter((id) => id !== raId).map((id) => (view.names[id] ?? '').split(' ')[0]).filter(Boolean);
    const hours = night?.finals ? settings.finalsShiftHours : settings.shiftHours;
    notes[d] = {
      summary: night?.finals ? `RA on call (finals week, ${hours})` : 'RA on call (night)',
      description: [`On-call shift ${hours}.`, night?.finals ? 'Finals week: this shift is longer than usual.' : '', partners.length ? `With ${partners.join(' and ')}.` : ''].filter(Boolean).join(' '),
    };
  }
  const ics = buildIcs({
    calendarName: `${view.term.name} on-call (${name})`,
    nights,
    summary: 'RA on call (night)',
    uidPrefix: `${view.schedule.id}-${raId}`,
    notes,
  });
  const file = `${view.term.name}-${name}`.replace(/[^\w-]+/g, '-');
  return new NextResponse(ics, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="${file}.ics"` },
  });
}
