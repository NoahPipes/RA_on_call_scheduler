import 'server-only';
import { createScorerFromEnv, scoreMany, type CommentScoreItem, type ScoreRequest } from '@ra/comments';
import type { Assignments, EngineInput } from '@ra/engine';
import type { createClient } from '@/lib/supabase/server';
import { loadMembers, loadTerm } from '@/lib/term/load';
import { termSettingsOf } from '@/lib/term/settings';

type Db = Awaited<ReturnType<typeof createClient>>;

/** What is stored in schedules.comment_analysis. */
export type CommentAnalysis = {
  status: 'scored' | 'unavailable' | 'failed';
  model?: string;
  scoredAt: string;
  items: CommentScoreItem[];
  notes: string[];
  error?: string;
};

export type ScheduleCommentResult = { commentScore: number; analysis: CommentAnalysis };

const NO_KEY = 'No ANTHROPIC_API_KEY is set on the server, so comments were not scored.';

/**
 * Scores the comments for each schedule with the AI (one call per schedule, a few at a time).
 * Never throws: when the AI is missing or fails, that schedule gets 0 comment points and an analysis
 * that says why, so the base score still ranks it and the admin can retry.
 */
export async function scoreComments(db: Db, termId: string, input: EngineInput, schedules: Assignments[]): Promise<ScheduleCommentResult[]> {
  const now = new Date().toISOString();
  const unavailable = (status: CommentAnalysis['status'], error: string): ScheduleCommentResult[] =>
    schedules.map(() => ({ commentScore: 0, analysis: { status, scoredAt: now, items: [], notes: [], error } }));
  try {
    const [{ data: comments }, members, term] = await Promise.all([
      db.from('comments').select('user_id, text').eq('term_id', termId),
      loadMembers(db, termId),
      loadTerm(db, termId),
    ]);
    const ras = input.ras.map((r) => {
      const m = members.find((x) => x.id === r.id);
      return { id: r.id, name: m ? `${m.firstName} ${m.lastName}`.trim() : r.name };
    });
    const known = new Set(ras.map((r) => r.id));
    const list = (comments ?? []).filter((c) => c.text.trim() && known.has(c.user_id)).map((c) => ({ raId: c.user_id, text: c.text }));
    if (list.length === 0) return schedules.map(() => ({ commentScore: 0, analysis: { status: 'scored', scoredAt: now, items: [], notes: ['No comments to score.'] } }));

    const scorer = createScorerFromEnv();
    if (!scorer) return unavailable('unavailable', NO_KEY);
    const breaks = term ? termSettingsOf(term).breaks : [];
    const reqs: ScoreRequest[] = schedules.map((assignments) => ({ nights: input.nights, assignments, ras, comments: list, breaks }));
    const results = await scoreMany(scorer, reqs, input.settings.weights);
    return results.map((r): ScheduleCommentResult =>
      r.ok
        ? { commentScore: r.commentScore, analysis: { status: 'scored', model: r.model, scoredAt: now, items: r.items, notes: r.notes } }
        : { commentScore: 0, analysis: { status: 'failed', scoredAt: now, items: [], notes: [], error: r.error } },
    );
  } catch (e) {
    console.error('[comments] scoring failed', e);
    return unavailable('failed', 'Comment scoring hit an unexpected error.');
  }
}

/** One line for the admin about how scoring went across a set of results. */
export function scoringSummary(results: ScheduleCommentResult[]): string | null {
  const failed = results.filter((r) => r.analysis.status !== 'scored');
  if (failed.length === 0) return null;
  const why = failed[0]!.analysis.error ?? 'unknown reason';
  return `Comments could not be scored for ${failed.length} of ${results.length} schedules (${why}). They are ranked by base score; use “Re-score comments” on the Results page to retry.`;
}
