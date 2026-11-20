'use server';

import { createParserFromEnv } from '@ra/comments';
import { validateRule, type Assignments, type EngineInput, type EngineSettings, type Rule } from '@ra/engine';
import { revalidatePath } from 'next/cache';
import type { Json } from '@/lib/database.types';
import { requireAdmin } from '@/lib/auth/current';
import { summarize } from '@/lib/schedule/summary';
import { createClient } from '@/lib/supabase/server';
import { loadMembers, loadTerm } from '@/lib/term/load';
import { settingsToJson, termSettingsOf } from '@/lib/term/settings';

const j = (v: unknown) => JSON.parse(JSON.stringify(v ?? null)) as NonNullable<Json>;

// ---------------------------------------------------------------- comments
export async function saveCommentRulesAction(termId: string, userId: string, rawRules: unknown[], approved: boolean) {
  await requireAdmin();
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) return { error: 'Term not found.' };
  const members = await loadMembers(db, termId);
  const ctx = { raIds: new Set(members.map((m) => m.id)), selfId: userId, termStart: term.start_date, termEnd: term.end_date };
  const rules: Rule[] = [];
  const problems: string[] = [];
  for (const r of rawRules) {
    const v = validateRule(r, ctx);
    if (v.error) problems.push(v.error);
    else rules.push(v.rule);
  }
  if (problems.length) return { error: problems.join(' ') };
  const { error } = await db.from('comments').update({ parsed_rules: j(rules), approved }).eq('term_id', termId).eq('user_id', userId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/terms/${termId}`, 'layout');
  return { ok: true };
}

export async function parseCommentsAction(termId: string, userIds: string[]) {
  await requireAdmin();
  const parser = createParserFromEnv();
  if (parser.name === 'none') return { error: 'No ANTHROPIC_API_KEY is set on the server, so build the rules with the dropdowns.' };
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) return { error: 'Term not found.' };
  const members = await loadMembers(db, termId);
  const roster = members.map((m) => ({ id: m.id, firstName: m.firstName, lastName: m.lastName }));
  const { data: comments } = await db.from('comments').select('user_id, text').eq('term_id', termId).in('user_id', userIds);
  for (const c of comments ?? []) {
    if (!c.text.trim()) continue;
    const res = await parser.parse({ comment: c.text, authorId: c.user_id, roster, termStart: term.start_date, termEnd: term.end_date });
    await db
      .from('comments')
      .update({ parsed_rules: j(res.rules), parse_issues: j(res.issues), parsed_at: new Date().toISOString(), approved: false })
      .eq('term_id', termId)
      .eq('user_id', c.user_id);
  }
  revalidatePath(`/admin/terms/${termId}`, 'layout');
  return { ok: true };
}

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
  // Same ranking as the engine: shortlist by base score, then base + comment.
  const byBase = [...scored].sort((a, b) => b.sum.baseScore - a.sum.baseScore);
  const baseRank = new Map(byBase.map((x, i) => [x, i + 1]));
  scored.sort((a, b) => b.sum.totalScore - a.sum.totalScore || baseRank.get(a)! - baseRank.get(b)!);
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
    comment_score: sum.commentScore,
    assignments: j(s.assignments),
    per_ra_stats: j(sum.perRa),
    rule_results: j(sum.comments.results),
  }));
  if (rows.length) {
    const ins = await db.from('schedules').insert(rows);
    if (ins.error) return { error: ins.error.message };
  }
  revalidatePath(`/admin/terms/${termId}`, 'layout');
  return { ok: true, runId: run.id };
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
  const fields = {
    assignments: j(assignments),
    base_score: sum.baseScore,
    comment_score: sum.commentScore,
    per_ra_stats: j(sum.perRa),
    rule_results: j(sum.comments.results),
  };
  if (asCopy) {
    const { data: max } = await db.from('schedules').select('rank').eq('run_id', r.row.run_id).order('rank', { ascending: false }).limit(1).single();
    const { data, error } = await db
      .from('schedules')
      .insert({ ...fields, run_id: r.row.run_id, term_id: r.row.term_id, rank: (max?.rank ?? 0) + 1 })
      .select('id')
      .single();
    if (error) return { error: error.message };
    revalidatePath(`/admin/terms/${r.row.term_id}`, 'layout');
    return { ok: true, id: data.id, warnings: sum.violations.map((v) => v.message) };
  }
  const { error } = await db.from('schedules').update(fields).eq('id', scheduleId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/terms/${r.row.term_id}`, 'layout');
  return { ok: true, id: scheduleId, warnings: sum.violations.map((v) => v.message) };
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
