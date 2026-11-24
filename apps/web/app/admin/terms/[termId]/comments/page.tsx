import type { CommentAnalysis } from '@/lib/comments/score';
import { notFound } from 'next/navigation';
import { card } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';
import { loadMembers, loadTerm } from '@/lib/term/load';

const STATUS_CLS = { met: 'bg-green-100 text-green-900', partial: 'bg-amber-100 text-amber-900', missed: 'bg-red-100 text-red-900', not_applicable: 'bg-slate-100 text-slate-700' };
const STATUS_LABEL = { met: 'Honoured', partial: 'Partly', missed: 'Missed', not_applicable: 'Nothing to score' };

export default async function CommentsPage({ params }: { params: Promise<{ termId: string }> }) {
  const { termId } = await params;
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) notFound();
  const members = await loadMembers(db, termId);
  const { data: comments } = await db.from('comments').select('user_id, text').eq('term_id', termId);
  // The schedule to show scores for: the published one, else the best of the newest run.
  const { data: pub } = await db.from('schedules').select('id, rank, comment_analysis').eq('term_id', termId).eq('is_published', true).maybeSingle();
  let shown = pub;
  if (!shown) {
    const { data: run } = await db.from('runs').select('id').eq('term_id', termId).order('started_at', { ascending: false }).limit(1).maybeSingle();
    if (run) ({ data: shown } = await db.from('schedules').select('id, rank, comment_analysis').eq('run_id', run.id).order('rank').limit(1).maybeSingle());
  }
  const analysis = (shown?.comment_analysis ?? null) as CommentAnalysis | null;
  const people = new Map(members.map((m) => [m.id, `${m.firstName} ${m.lastName}`.trim()]));
  const items = (comments ?? []).filter((c) => c.text.trim()).map((c) => ({ userId: c.user_id, name: people.get(c.user_id) ?? 'Unknown', text: c.text, score: analysis?.items.find((i) => i.raId === c.user_id) }));
  items.sort((a, b) => a.name.localeCompare(b.name));
  const aiEnabled = !!process.env.ANTHROPIC_API_KEY;
  return (
    <div className="space-y-4">
      <div className={card}>
        <p className="text-sm text-slate-600">
          Comments are read and scored by AI, one finished schedule at a time, right after you generate. For each comment it says how well the schedule honours it (0–100%) and
          how much the RA cares (1–3); points = honoured × importance × the comment multiplier in Generate settings. Nothing is approved by hand.{' '}
          {aiEnabled ? '' : <b>No ANTHROPIC_API_KEY is set on the server, so comments are not scored.</b>}
        </p>
        {shown && (
          <p className="mt-2 text-sm text-slate-600">
            Scores below are from {pub ? 'the published schedule' : `schedule #${shown.rank} of the latest run`}.
            {analysis?.status && analysis.status !== 'scored' && <span className="text-amber-800"> {analysis.error ?? 'Comments were not scored for it.'}</span>}
          </p>
        )}
      </div>
      {items.length === 0 && <p className="text-slate-600">No comments yet.</p>}
      {items.map((c) => (
        <section key={c.userId} className={card}>
          <h2 className="font-semibold">{c.name}</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm">{c.text}</p>
          {c.score ? (
            <p className="mt-2 text-sm">
              <span className={`rounded px-1.5 py-0.5 text-xs ${STATUS_CLS[c.score.status]}`}>{STATUS_LABEL[c.score.status]}{c.score.applicable ? ` · ${Math.round(c.score.satisfaction * 100)}%` : ''}</span>
              {c.score.applicable && <span className="ml-2 text-slate-600">importance {c.score.importance} · {c.score.points.toFixed(1)} pts</span>}
              <span className="mt-1 block text-slate-600">{c.score.reason}</span>
            </p>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Not scored yet.</p>
          )}
        </section>
      ))}
    </div>
  );
}
