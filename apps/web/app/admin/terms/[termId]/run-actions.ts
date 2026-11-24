'use server';

import type { Assignments, EngineInput, EngineSettings } from '@ra/engine';
import { revalidatePath } from 'next/cache';
import type { Json } from '@/lib/database.types';
import { requireAdmin } from '@/lib/auth/current';
import { scoreComments, scoringSummary } from '@/lib/comments/score';
import { summarize } from '@/lib/schedule/summary';
import { createClient } from '@/lib/supabase/server';
import { loadTerm } from '@/lib/term/load';
import { settingsToJson, termSettingsOf } from '@/lib/term/settings';

const j = (v: unknown) => JSON.parse(JSON.stringify(v ?? null)) as NonNullable<Json>;

// ---------------------------------------------------------------- generate
export async function saveGeneratorSettingsAction(termId: string, generator: Omit<EngineSettings, 'minGapDays' | 'weekendQuota' | 'extraShiftPins' | 'seed'>) {
  await requireAdmin();
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) return { error: 'Term not found.' };
  const s = termSettingsOf(term);
  const { error } = await db.from('terms').update({ settings: settingsToJson({ ...s, generator }) }).eq('id', termId);
  return error ? { error: error.message } : { ok: true };
}

export type RunUpload = {
  input: EngineInput;
  durationMs: number;
  runs: number;
  feasibility: unknown;
  schedules: { assignments: Assignments }[];
};

/** Store a finished run. Every schedule is re-validated and re-scored on the server. */
export async function saveRunAction(termId: string, upload: RunUpload) {
  const me = await requireAdmin();
  const db = await createClient();
  const { input } = upload;
  const scored = upload.schedules.map((s) => ({ s, sum: summarize(input, s.assignments) }));
  if (scored.some((x) => x.sum.violations.length > 0)) return { error: 'A schedule failed validation on the server; it was not saved.' };
  // The shortlist comes from the generator ordered by base score. The AI then scores every
  // schedule's comments, and the final order is base + comment points (ties keep base order).
  const byBase = [...scored].sort((a, b) => b.sum.baseScore - a.sum.baseScore);
  const baseRank = new Map(byBase.map((x, i) => [x, i + 1]));
  const ai = await scoreComments(db, termId, input, scored.map((x) => x.s.assignments));
  const withAi = scored.map((x, i) => ({ ...x, ai: ai[i]! }));
  withAi.sort((a, b) => b.sum.baseScore + b.ai.commentScore - (a.sum.baseScore + a.ai.commentScore) || baseRank.get(a)! - baseRank.get(b)!);
  const { data: run, error } = await db
    .from('runs')
    .insert({
      term_id: termId,
      seed: input.settings.seed,
      settings_snapshot: j({ input }),
      duration_ms: Math.round(upload.durationMs),
      schedules_found: upload.schedules.length,
      feasibility_report: j({ ...(upload.feasibility as object), runs: upload.runs }),
      created_by: me.id,
    })
    .select('id')
    .single();
  if (error || !run) return { error: error?.message ?? 'Could not save the run.' };
  const rows = withAi.map(({ s, sum, ai: r }, i) => ({
    run_id: run.id,
    term_id: termId,
    rank: i + 1,
    base_score: sum.baseScore,
    comment_score: r.commentScore,
    assignments: j(s.assignments),
    per_ra_stats: j(sum.perRa),
    rule_results: j([]),
    comment_analysis: j(r.analysis),
  }));
  if (rows.length) {
    const ins = await db.from('schedules').insert(rows);
    if (ins.error) return { error: ins.error.message };
  }
  revalidatePath(`/admin/terms/${termId}`, 'layout');
  return { ok: true, runId: run.id, warning: scoringSummary(ai) ?? undefined };
}

// ---------------------------------------------------------------- schedules
async function runInput(db: Awaited<ReturnType<typeof createClient>>, scheduleId: string) {
  const { data } = await db.from('schedules').select('id, term_id, run_id, is_published, runs!inner(settings_snapshot)').eq('id', scheduleId).single();
  if (!data) return null;
  const input = (data.runs.settings_snapshot as { input?: EngineInput } | null)?.input;
  return input ? { row: data, input } : null;
}

export async function saveEditsAction(scheduleId: string, assignments: Assignments, asCopy: boolean) {
  await requireAdmin();
  const db = await createClient();
  const r = await runInput(db, scheduleId);
  if (!r) return { error: 'Schedule not found.' };
  const sum = summarize(r.input, assignments);
  // The edited schedule's comments are scored again by the AI. If that fails, an in-place edit keeps
  // its previous comment points (flagged below) instead of silently dropping them to zero.
  const [ai] = await scoreComments(db, r.row.term_id, r.input, [assignments]);
  const scoredOk = ai!.analysis.status === 'scored';
  const fields = {
    assignments: j(assignments),
    base_score: sum.baseScore,
    per_ra_stats: j(sum.perRa),
    rule_results: j([]),
  };
  const aiFields = { comment_score: ai!.commentScore, comment_analysis: j(ai!.analysis) };
  const warning = scoredOk ? undefined : `Comments could not be re-scored (${ai!.analysis.error ?? 'unknown reason'}).${asCopy ? '' : ' The previous comment points were kept.'}`;
  if (asCopy) {
    const { data: max } = await db.from('schedules').select('rank').eq('run_id', r.row.run_id).order('rank', { ascending: false }).limit(1).single();
    const { data, error } = await db
      .from('schedules')
      .insert({ ...fields, ...aiFields, run_id: r.row.run_id, term_id: r.row.term_id, rank: (max?.rank ?? 0) + 1 })
      .select('id')
      .single();
    if (error) return { error: error.message };
    revalidatePath(`/admin/terms/${r.row.term_id}`, 'layout');
    return { ok: true, id: data.id, warnings: sum.violations.map((v) => v.message), warning };
  }
  const { error } = await db.from('schedules').update(scoredOk ? { ...fields, ...aiFields } : fields).eq('id', scheduleId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/terms/${r.row.term_id}`, 'layout');
  return { ok: true, id: scheduleId, warnings: sum.violations.map((v) => v.message), warning };
}

/** Score every schedule of a run again (after RAs changed comments, or when the first attempt failed), then re-rank. */
export async function rescoreRunAction(runId: string) {
  await requireAdmin();
  const db = await createClient();
  const { data: run } = await db.from('runs').select('id, term_id, settings_snapshot').eq('id', runId).maybeSingle();
  const input = (run?.settings_snapshot as { input?: EngineInput } | null)?.input;
  if (!run || !input) return { error: 'Run not found.' };
  const { data: rows } = await db.from('schedules').select('id, rank, base_score, assignments').eq('run_id', runId);
  if (!rows?.length) return { error: 'This run has no schedules.' };
  const ai = await scoreComments(db, run.term_id, input, rows.map((x) => x.assignments as Assignments));
  const failed = ai.filter((a) => a.analysis.status !== 'scored');
  if (failed.length === ai.length) return { error: `Comments could not be scored (${failed[0]!.analysis.error ?? 'unknown reason'}). Nothing was changed.` };
  const next = rows.map((row, i) => ({ row, ai: ai[i]! }));
  next.sort((a, b) => b.row.base_score + b.ai.commentScore - (a.row.base_score + a.ai.commentScore) || a.row.rank - b.row.rank);
  for (const [i, { row, ai: r }] of next.entries()) {
    const patch = r.analysis.status === 'scored' ? { comment_score: r.commentScore, comment_analysis: j(r.analysis), rank: i + 1 } : { rank: i + 1 };
    const { error } = await db.from('schedules').update(patch).eq('id', row.id);
    if (error) return { error: error.message };
  }
  revalidatePath(`/admin/terms/${run.term_id}`, 'layout');
  return { ok: true, warning: scoringSummary(ai) ?? undefined };
}

export async function publishAction(scheduleId: string, publish: boolean) {
  await requireAdmin();
  const db = await createClient();
  const r = await runInput(db, scheduleId);
  if (!r) return { error: 'Schedule not found.' };
  const termId = r.row.term_id;
  if (publish) {
    const { data: s } = await db.from('schedules').select('assignments').eq('id', scheduleId).single();
    const violations = summarize(r.input, s!.assignments as Assignments).violations;
    if (violations.length) return { error: `Fix these first: ${violations.map((v) => v.message).join(' ')}` };
    await db.from('schedules').update({ is_published: false }).eq('term_id', termId).eq('is_published', true);
    const { error } = await db.from('schedules').update({ is_published: true }).eq('id', scheduleId);
    if (error) return { error: error.message };
    await db.from('terms').update({ status: 'published' }).eq('id', termId);
  } else {
    await db.from('schedules').update({ is_published: false }).eq('id', scheduleId);
    await db.from('terms').update({ status: 'generating' }).eq('id', termId);
  }
  revalidatePath(`/admin/terms/${termId}`, 'layout');
  revalidatePath('/');
  return { ok: true };
}
