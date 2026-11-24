import Link from 'next/link';
import type { RaStats } from '@ra/engine';
import { LocalTime } from '@/components/LocalTime';
import { card } from '@/components/ui';
import type { CommentAnalysis } from '@/lib/comments/score';
import { createClient } from '@/lib/supabase/server';
import { RescoreButton } from './RescoreButton';

// Re-scoring asks the AI about every schedule in the run.
export const maxDuration = 300;

export default async function ResultsPage({ params }: { params: Promise<{ termId: string }> }) {
  const { termId } = await params;
  const db = await createClient();
  const { data: runs } = await db.from('runs').select('id, started_at, duration_ms, schedules_found, seed, feasibility_report').eq('term_id', termId).order('started_at', { ascending: false }).limit(10);
  const { data: schedules } = await db
    .from('schedules')
    .select('id, run_id, rank, base_score, comment_score, per_ra_stats, comment_analysis, is_published')
    .eq('term_id', termId)
    .order('rank');
  if (!runs?.length) {
    return (
      <p className="text-slate-600">
        No runs yet. Go to <Link className="text-brand underline" href={`/admin/terms/${termId}/generate`}>Generate</Link>.
      </p>
    );
  }
  return (
    <div className="space-y-6">
      {runs.map((run, ri) => {
        const list = (schedules ?? []).filter((s) => s.run_id === run.id);
        const top = list[0];
        return (
          <section key={run.id} className={card}>
            <h2 className="font-semibold">
              {ri === 0 ? 'Latest run' : 'Earlier run'} · <LocalTime iso={run.started_at} />
            </h2>
            <p className="text-sm text-slate-600">
              {(run.feasibility_report as { runs?: number } | null)?.runs ?? '?'} attempts in {((run.duration_ms ?? 0) / 1000).toFixed(0)} s · seed {run.seed} ·
              {' '}{list.length} shortlisted
            </p>
            <RescoreButton runId={run.id} />
            <div className="-mx-5 mt-3 overflow-x-auto px-5">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-slate-500">
                  <tr>
                    <th className="py-2">#</th><th>Total</th><th>Top picks (fewest)</th><th>Backups</th><th>Neutral</th><th>Comments honoured</th><th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.map((s) => {
                    const stats = Object.values(s.per_ra_stats as Record<string, RaStats>);
                    const analysis = (s.comment_analysis ?? null) as CommentAnalysis | null;
                    const applicable = analysis?.items.filter((i) => i.applicable) ?? [];
                    return (
                      <tr key={s.id} className={s.is_published ? 'bg-green-50' : ''}>
                        <td className="py-2 font-semibold">
                          <Link href={`/admin/terms/${termId}/schedules/${s.id}`} className="text-brand underline">{s.rank}</Link>
                          {s.is_published && <span className="ml-1 text-xs text-green-800">Published</span>}
                        </td>
                        <td>{(s.base_score + s.comment_score).toFixed(0)}</td>
                        <td>
                          {stats.reduce((a, r) => a + r.topsGranted, 0)} ({Math.min(...stats.map((r) => r.topsGranted))})
                        </td>
                        <td>{stats.reduce((a, r) => a + r.backupsGranted, 0)}</td>
                        <td>{stats.reduce((a, r) => a + r.neutrals, 0)}</td>
                        <td title={analysis?.error}>{analysis?.status === 'scored' ? (applicable.length ? `${applicable.filter((i) => i.status === 'met').length}/${applicable.length}` : '–') : analysis ? 'not scored' : '–'}</td>
                        <td className="text-right">
                          <Link href={`/admin/terms/${termId}/schedules/${s.id}`} className="inline-flex min-h-11 items-center px-2 text-brand">Open</Link>
                          <Link href={`/admin/terms/${termId}/schedules/${s.id}?view=ra`} className="inline-flex min-h-11 items-center px-2 text-brand">What each RA got</Link>
                          {top && top.id !== s.id && (
                            <Link href={`/admin/terms/${termId}/schedules/${s.id}?compare=${top.id}`} className="inline-flex min-h-11 items-center px-2 text-brand">Compare with #1</Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
