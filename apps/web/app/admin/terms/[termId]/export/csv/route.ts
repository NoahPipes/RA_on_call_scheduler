import { NextResponse, type NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/current';
import { scheduleCsv } from '@/lib/export/csv';
import { loadScheduleForView } from '@/lib/schedule/published';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest, { params }: { params: Promise<{ termId: string }> }) {
  await requireAdmin();
  const { termId } = await params;
  const view = await loadScheduleForView(await createClient(), termId, request.nextUrl.searchParams.get('schedule') ?? undefined);
  if (!view?.schedule) return new NextResponse('No schedule to export.', { status: 404 });
  const csv = scheduleCsv(view.nights, view.schedule.assignments, (id) => view.names[id] ?? id);
  const file = `${view.term.name}-schedule-${view.schedule.rank}`.replace(/[^\w-]+/g, '-');
  return new NextResponse(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${file}.csv"` } });
}
