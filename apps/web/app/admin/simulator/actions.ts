'use server';

import type { Rule } from '@ra/engine';
import { simulate, type SimOptions } from '@ra/sim';
import { redirect } from 'next/navigation';
import type { Json } from '@/lib/database.types';
import { requireAdmin } from '@/lib/auth/current';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { settingsToJson } from '@/lib/term/settings';

/**
 * Fills a sandbox term with fake RAs (spec phase 7): fake users that can never
 * sign in (is_fake, @sim.invalid emails), their submitted preferences, and their
 * comments with the intended rules already approved.
 */
export async function createSandboxAction(opts: SimOptions): Promise<{ error?: string }> {
  await requireAdmin();
  if (!(opts.ras >= 2 && opts.ras <= 40)) return { error: 'Choose between 2 and 40 fake RAs.' };
  const sim = simulate({ ...opts, engine: {} });
  const admin = createAdminClient();
  const db = await createClient();
  const tag = Math.random().toString(36).slice(2, 7);
  const idMap = new Map<string, string>();
  for (const ra of sim.ras) {
    const email = ra.email.replace('@sim.invalid', `+${tag}@sim.invalid`);
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, ban_duration: '876000h' });
    if (error || !data.user) return { error: `Could not create fake RA: ${error?.message}` };
    idMap.set(ra.id, data.user.id);
    await admin.from('users').insert({ id: data.user.id, email, first_name: ra.firstName, last_name: ra.lastName, role: 'ra', is_fake: true });
  }
  const { data: term, error } = await db
    .from('terms')
    .insert({
      name: `Sandbox ${sim.ras.length} RAs · contention ${opts.contention} · seed ${opts.seed}`,
      start_date: sim.term.startDate,
      end_date: sim.term.endDate,
      status: 'generating',
      is_sandbox: true,
      settings: settingsToJson(sim.term),
    })
    .select('id')
    .single();
  if (error || !term) return { error: error?.message ?? 'Could not create the sandbox term.' };
  const now = new Date().toISOString();
  await admin.from('term_members').insert(sim.ras.map((r) => ({ term_id: term.id, user_id: idMap.get(r.id)!, submitted_at: now })));
  const prefs = sim.ras.flatMap((r) =>
    (['top', 'backup', 'blackout'] as const).flatMap((kind) => r.submission[kind].map((date) => ({ term_id: term.id, user_id: idMap.get(r.id)!, date, kind }))),
  );
  await admin.from('preferences').insert(prefs);
  const remap = (rule: Rule): Rule => ('otherRaId' in rule ? ({ ...rule, otherRaId: idMap.get(rule.otherRaId) ?? rule.otherRaId } as Rule) : rule);
  const comments = sim.ras
    .filter((r) => r.comment)
    .map((r) => ({
      term_id: term.id,
      user_id: idMap.get(r.id)!,
      text: r.comment!,
      parsed_rules: r.intendedRules.map(remap) as unknown as Json,
      approved: true,
      parsed_at: now,
    }));
  if (comments.length) await admin.from('comments').insert(comments);
  redirect(`/admin/terms/${term.id}/generate`);
}
