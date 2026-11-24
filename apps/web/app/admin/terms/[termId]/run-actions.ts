'use server';

import type { Assignments, EngineInput, EngineSettings } from '@ra/engine';
import { revalidatePath } from 'next/cache';
import type { Json } from '@/lib/database.types';
import { requireAdmin } from '@/lib/auth/current';
import { scoreComments } from '@/lib/comments/score';
import { summarize } from '@/lib/schedule/summary';
import { createClient } from '@/lib/supabase/server';
import { loadEngineMembers, loadOverrides, loadTerm } from '@/lib/term/load';
import { buildEngineInput, settingsToJson, termSettingsOf } from '@/lib/term/settings';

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

/**
 * Everyone's preferences as they are right now. The Generate button calls this just before it starts,
 * so a submission made after the page was opened is never left out of a run.
 */
export async function freshEngineInputAction(termId: string): Promise<{ input: EngineInput } | { error: string }> {
  await requireAdmin();
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) return { error: 'Term not found.' };
  const [overrides, members] = await Promise.all([loadOverrides(db, termId), loadEngineMembers(db, termId)]);
  return { input: buildEngineInput(term, overrides, members, 1) };
}

/** Names of RAs whose preferences (or membership) differ between a run's input and the database now. */
async function changedSince(db: Awaited<ReturnType<typeof createClient>>, termId: string, input: EngineInput): Promise<string[]> {
  const now = await loadEngineMembers(db, termId);
  const key = (r: { top: string[]; backup: string[]; blackout: string[] }) => JSON.stringify([[...r.top].sort(), [...r.backup].sort(), [...r.blackout].sort()]);
  const was = new Map(input.ras.map((r) => [r.id, r]));
  const out: string[] = [];
  for (const m of now) {
    const r = was.get(m.id);
    if (!r || key(r) !== key(m)) out.push(m.name);
  }
  for (const r of input.ras) if (!now.some((m) => m.id === r.id)) out.push(r.name);
  return out;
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
  // Saved in base-score order. The AI then scores each schedule's comments one at a time from the
  // browser (so the admin sees progress and several run in parallel), and rerankRunAction re-orders.
  scored.sort((a, b) => b.sum.baseScore - a.sum.baseScore);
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
  const rows = scored.map(({ s, sum }, i) => ({
    run_id: run.id,
    term_id: termId,
    rank: i + 1,
    base_score: sum.baseScore,
    comment_score: 0,
    assignments: j(s.assignments),
    per_ra_stats: j(sum.perRa),
    rule_results: j([]),
  }));
  let scheduleIds: string[] = [];
  if (rows.length) {
    const ins = await db.from('schedules').insert(rows).select('id');
    if (ins.error) return { error: ins.error.message };
    scheduleIds = (ins.data ?? []).map((x) => x.id);
  }
  revalidatePath(`/admin/terms/${termId}`, 'layout');
  // Preferences can still change while a run is going (the term may still be collecting).
  const changed = await changedSince(db, termId, input);
  return { ok: true, runId: run.id, scheduleIds, changed };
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

/** Put a run's schedules in order of base + comment points (ties keep the old order). Returns how many have no AI score. */
export async function rerankRunAction(runId: string) {
  await requireAdmin();
  const db = await createClient();
  const { data: rows } = await db.from('schedules').select('id, term_id, rank, base_score, comment_score, comment_analysis').eq('run_id', runId);
  if (!rows?.length) return { error: 'This run has no schedules.' };
  const next = [...rows].sort((a, b) => b.base_score + b.comment_score - (a.base_score + a.comment_score) || a.rank - b.rank);
  for (const [i, row] of next.entries()) {
    if (row.rank === i + 1) continue;
    const { error } = await db.from('schedules').update({ rank: i + 1 }).eq('id', row.id);
    if (error) return { error: error.message };
  }
  const unscored = rows.filter((r) => (r.comment_analysis as { status?: string } | null)?.status !== 'scored').length;
  revalidatePath(`/admin/terms/${rows[0]!.term_id}`, 'layout');
  return { ok: true, unscored, total: rows.length };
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
