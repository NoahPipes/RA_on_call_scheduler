/**
 * Loads a fully simulated demo term into a LOCAL Supabase, so the app can be explored (and the README
 * screenshots reproduced) without any real data:
 *
 *   npx supabase start            # from the repo root
 *   npm run seed:demo -w @ra/web  # or: cd apps/web && npm run seed:demo
 *
 * Adds 16 made-up RAs (@example.edu addresses), their preferences and comments, a "Spring 2027 (demo)"
 * term, and the three best schedules from a real run (with the AI's comment reasons), then publishes #1.
 * Safe to run again: it replaces the demo term. Refuses to run against anything but localhost.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nameCodes } from '@ra/comments';
import type { Assignments } from '@ra/engine';
import { createClient } from '@supabase/supabase-js';
import type { Database, Json } from '../lib/database.types';
import { summarize } from '../lib/schedule/summary';
import { buildEngineInput, type MemberData, type TermRow } from '../lib/term/settings';

type Demo = {
  term: { name: string; start_date: string; end_date: string; settings: Record<string, unknown> };
  ras: { f: string; l: string; top: string; backup: string; blackout: string; comment: string }[];
  run: { seed: number; durationMs: number; attempts: number };
  nights: string[];
  schedules: { rank: number; who: string; items: { ra: number; satisfaction: number; importance: 1 | 2 | 3; status: string; reason: string }[]; expectedCommentScore: number }[];
};

const here = dirname(fileURLToPath(import.meta.url));
const j = (v: unknown) => JSON.parse(JSON.stringify(v)) as NonNullable<Json>;

function loadEnv() {
  for (const p of [join(here, '..', '.env.local'), join(here, '..', '..', '..', '.env.local')]) {
    try {
      for (const raw of readFileSync(p, 'utf8').split(/\r?\n/)) {
        const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(raw);
        if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, '');
      }
      return;
    } catch {
      /* try the next one */
    }
  }
}

async function main() {
  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const secret = process.env.SUPABASE_SECRET_KEY ?? '';
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url)) throw new Error(`Refusing to seed ${url || '(no NEXT_PUBLIC_SUPABASE_URL)'}: the demo only goes into a local Supabase.`);
  if (!secret) throw new Error('SUPABASE_SECRET_KEY is missing from apps/web/.env.local.');
  const db = createClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const demo = JSON.parse(readFileSync(join(here, 'demo', 'demo-term.json'), 'utf8')) as Demo;
  const year = demo.term.start_date.slice(0, 4);
  const dates = (s: string) => (s ? s.split(',').map((md) => `${year}-${md.slice(0, 2)}-${md.slice(2)}`) : []);

  // 1. RAs (re-used if they already exist).
  const ids: string[] = [];
  for (const ra of demo.ras) {
    const email = `${ra.f}.${ra.l}@example.edu`.toLowerCase();
    const { data: found } = await db.from('users').select('id').eq('email', email).maybeSingle();
    let id = found?.id;
    if (!id) {
      const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
      if (error || !data.user) throw new Error(`Could not create ${email}: ${error?.message}`);
      id = data.user.id;
      const ins = await db.from('users').insert({ id, email, first_name: ra.f, last_name: ra.l, role: 'ra' });
      if (ins.error) throw new Error(ins.error.message);
    }
    ids.push(id);
  }

  // 2. The term (replacing an earlier demo copy).
  await db.from('terms').delete().eq('name', demo.term.name);
  const { data: term, error: termErr } = await db
    .from('terms')
    .insert({ name: demo.term.name, start_date: demo.term.start_date, end_date: demo.term.end_date, settings: j(demo.term.settings), status: 'published', submission_deadline: `${year}-01-10T23:59:00Z` })
    .select('id, name, start_date, end_date, submission_deadline, status, settings, is_sandbox')
    .single();
  if (termErr || !term) throw new Error(termErr?.message ?? 'term insert failed');

  const submitted = `${Number(year) - 1}-12-02T16:26:45Z`;
  await db.from('term_members').insert(ids.map((user_id) => ({ term_id: term.id, user_id, submitted_at: submitted })));
  const prefs = demo.ras.flatMap((ra, i) =>
    (['top', 'backup', 'blackout'] as const).flatMap((kind) => dates(ra[kind]).map((date) => ({ term_id: term.id, user_id: ids[i]!, date, kind }))),
  );
  const p = await db.from('preferences').insert(prefs);
  if (p.error) throw new Error(p.error.message);
  const c = await db.from('comments').insert(demo.ras.flatMap((ra, i) => (ra.comment ? [{ term_id: term.id, user_id: ids[i]!, text: ra.comment }] : [])));
  if (c.error) throw new Error(c.error.message);

  // 3. One stored run with the three best schedules, scored exactly as the app scores them.
  const members: MemberData[] = demo.ras.map((ra, i) => ({ id: ids[i]!, name: ra.f, top: dates(ra.top), backup: dates(ra.backup), blackout: dates(ra.blackout), rules: [] }));
  const input = buildEngineInput(term as TermRow, [], members, demo.run.seed);
  const { data: admin } = await db.from('users').select('id').eq('role', 'admin').limit(1).maybeSingle();
  const { data: run, error: runErr } = await db
    .from('runs')
    .insert({ term_id: term.id, seed: demo.run.seed, settings_snapshot: j({ input }), duration_ms: demo.run.durationMs, schedules_found: demo.schedules.length, feasibility_report: j({ ok: true, problems: [], warnings: [], runs: demo.run.attempts }), created_by: admin?.id ?? null })
    .select('id')
    .single();
  if (runErr || !run) throw new Error(runErr?.message ?? 'run insert failed');
  // The model saw RA01, RA02… in roster order; show names instead.
  const codeToName = new Map(input.ras.map((r, i) => [`RA${String(i + 1).padStart(2, '0')}`, `${demo.ras[ids.indexOf(r.id)]!.f} ${demo.ras[ids.indexOf(r.id)]!.l}`]));
  const multiplier = input.settings.weights.commentMultiplier;
  for (const s of demo.schedules) {
    const assignments: Assignments = Object.fromEntries(demo.nights.map((d, k) => [d, [ids[parseInt(s.who[k]!, 16)]!]]));
    const sum = summarize(input, assignments);
    if (sum.violations.length) throw new Error(`Demo schedule #${s.rank} breaks a hard rule: ${sum.violations[0]!.message}`);
    const items = s.items.map((it) => {
      const applicable = it.status !== 'not_applicable';
      return { raId: ids[it.ra]!, applicable, satisfaction: it.satisfaction, importance: it.importance, points: applicable ? it.satisfaction * it.importance * multiplier : 0, status: it.status, reason: nameCodes(it.reason, codeToName) };
    });
    const commentScore = items.reduce((a, x) => a + x.points, 0);
    const ins = await db.from('schedules').insert({
      run_id: run.id,
      term_id: term.id,
      rank: s.rank,
      base_score: sum.baseScore,
      comment_score: commentScore,
      assignments: j(assignments),
      per_ra_stats: j(sum.perRa),
      rule_results: j([]),
      comment_analysis: j({ status: 'scored', model: 'claude-haiku-5-5', scoredAt: submitted, items, notes: [] }),
      is_published: s.rank === 1,
    });
    if (ins.error) throw new Error(ins.error.message);
    console.log(`  schedule #${s.rank}: base ${sum.baseScore.toFixed(0)} + comments ${commentScore.toFixed(1)}`);
  }
  console.log(`✓ Demo term "${term.name}" is ready with ${ids.length} RAs. Sign in as an admin, or as any RA (e.g. maya.brooks@example.edu) through the local email inbox.`);
}

main().catch((e) => {
  console.error(`✗ ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
