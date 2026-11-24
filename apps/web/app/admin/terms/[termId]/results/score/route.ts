import { NextResponse, type NextRequest } from 'next/server';
import type { Assignments, EngineInput } from '@ra/engine';
import { requireAdmin } from '@/lib/auth/current';
import { scoreComments } from '@/lib/comments/score';
import type { Json } from '@/lib/database.types';
import { createClient } from '@/lib/supabase/server';

// One schedule per request, so the browser can run several in parallel and show progress.
export const maxDuration = 120;

/** POST { scheduleId, keepOnFailure? }: have the AI score this schedule's comments and store the result. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ termId: string }> }) {
  await requireAdmin();
  const { termId } = await params;
  const body = (await request.json().catch(() => ({}))) as { scheduleId?: string; keepOnFailure?: boolean };
  if (!body.scheduleId) return NextResponse.json({ error: 'scheduleId is required.' }, { status: 400 });
  const db = await createClient();
  const { data } = await db.from('schedules').select('id, term_id, assignments, runs!inner(settings_snapshot)').eq('id', body.scheduleId).maybeSingle();
  const input = (data?.runs.settings_snapshot as { input?: EngineInput } | null)?.input;
  if (!data || data.term_id !== termId || !input) return NextResponse.json({ error: 'Schedule not found.' }, { status: 404 });

  const [r] = await scoreComments(db, termId, input, [data.assignments as Assignments]);
  const scored = r!.analysis.status === 'scored';
  // A retry that fails keeps the schedule's earlier score instead of wiping it.
  if (scored || !body.keepOnFailure) {
    const { error } = await db
      .from('schedules')
      .update({ comment_score: r!.commentScore, comment_analysis: JSON.parse(JSON.stringify(r!.analysis)) as NonNullable<Json> })
      .eq('id', data.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: scored, status: r!.analysis.status, error: r!.analysis.error ?? null });
}
