import type { Assignments, EngineInput } from '@ra/engine';
import { notFound } from 'next/navigation';
import type { CommentAnalysis } from '@/lib/comments/score';
import { createClient } from '@/lib/supabase/server';
import { loadTerm } from '@/lib/term/load';
import { termSettingsOf } from '@/lib/term/settings';
import { ScheduleView } from './ScheduleView';

async function loadSchedule(db: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data } = await db
    .from('schedules')
    .select('id, rank, is_published, assignments, term_id, comment_score, comment_analysis, runs!inner(settings_snapshot)')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const input = (data.runs.settings_snapshot as { input?: EngineInput }).input;
  return input
    ? { id: data.id, rank: data.rank, published: data.is_published, termId: data.term_id, assignments: data.assignments as Assignments, input, commentScore: data.comment_score, analysis: (data.comment_analysis ?? null) as CommentAnalysis | null }
    : null;
}

export default async function SchedulePage({ params, searchParams }: { params: Promise<{ termId: string; scheduleId: string }>; searchParams: Promise<{ compare?: string; view?: string }> }) {
  const { termId, scheduleId } = await params;
  const { compare, view } = await searchParams;
  const db = await createClient();
  const s = await loadSchedule(db, scheduleId);
  if (!s || s.termId !== termId) notFound();
  const other = compare ? await loadSchedule(db, compare) : null;
  const { data: names } = await db.rpc('term_roster', { t: termId });
  const fullNames = Object.fromEntries((names ?? []).map((n) => [n.id, `${n.first_name} ${n.last_name}`.trim()]));
  const term = await loadTerm(db, termId);
  const finalsShiftHours = term ? termSettingsOf(term).finalsShiftHours : '5pm–8am';
  return (
    <ScheduleView
      termId={termId}
      scheduleId={s.id}
      rank={s.rank}
      published={s.published}
      input={s.input}
      initial={s.assignments}
      commentScore={s.commentScore}
      analysis={s.analysis}
      compare={other ? { id: other.id, rank: other.rank, assignments: other.assignments, commentScore: other.commentScore, analysis: other.analysis } : null}
      fullNames={fullNames}
      initialView={view === 'ra' ? 'ra' : 'calendar'}
      finalsShiftHours={finalsShiftHours}
    />
  );
}
