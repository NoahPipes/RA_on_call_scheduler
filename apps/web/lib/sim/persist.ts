import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Rule } from '@ra/engine';
import type { Simulation } from '@ra/sim';
import type { Database, Json } from '@/lib/database.types';

type Db = SupabaseClient<Database>;

/**
 * Writes a simulation's fake RAs into a term: fake users that can never sign in
 * (is_fake, banned, @sim.invalid addresses nothing can reach), their submitted
 * preferences, and their comments with the intended rules already approved.
 * Used by the sandbox simulator and by pilot mode ("fill the empty spots").
 */
export async function addFakeRas(admin: Db, termId: string, sim: Simulation): Promise<{ error?: string; added: number }> {
  const tag = Math.random().toString(36).slice(2, 7);
  const idMap = new Map<string, string>();
  const created: string[] = [];
  const undo = async () => {
    for (const id of created) await admin.auth.admin.deleteUser(id);
  };
  for (const ra of sim.ras) {
    const email = ra.email.replace('@sim.invalid', `+${tag}@sim.invalid`);
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, ban_duration: '876000h' });
    if (error || !data.user) {
      await undo();
      return { error: `Could not create a fake RA: ${error?.message}`, added: 0 };
    }
    created.push(data.user.id);
    idMap.set(ra.id, data.user.id);
    const { error: insertError } = await admin.from('users').insert({
      id: data.user.id,
      email,
      first_name: ra.firstName,
      last_name: ra.lastName,
      role: 'ra',
      is_fake: true,
    });
    if (insertError) {
      await undo();
      return { error: `Could not create a fake RA: ${insertError.message}`, added: 0 };
    }
  }
  const now = new Date().toISOString();
  await admin.from('term_members').insert(sim.ras.map((r) => ({ term_id: termId, user_id: idMap.get(r.id)!, submitted_at: now })));
  const prefs = sim.ras.flatMap((r) =>
    (['top', 'backup', 'blackout'] as const).flatMap((kind) => r.submission[kind].map((date) => ({ term_id: termId, user_id: idMap.get(r.id)!, date, kind }))),
  );
  if (prefs.length) await admin.from('preferences').insert(prefs);
  const remap = (rule: Rule): Rule => ('otherRaId' in rule ? ({ ...rule, otherRaId: idMap.get(rule.otherRaId) ?? rule.otherRaId } as Rule) : rule);
  const comments = sim.ras
    .filter((r) => r.comment)
    .map((r) => ({
      term_id: termId,
      user_id: idMap.get(r.id)!,
      text: r.comment!,
      parsed_rules: r.intendedRules.map(remap) as unknown as Json,
      approved: true,
      parsed_at: now,
    }));
  if (comments.length) await admin.from('comments').insert(comments);
  return { added: sim.ras.length };
}

/** Deletes every fake RA that belongs to a term (their submissions go with them). */
export async function removeFakeRas(admin: Db, termId: string): Promise<number> {
  const { data } = await admin.from('term_members').select('user_id, users!inner(is_fake)').eq('term_id', termId).eq('users.is_fake', true);
  for (const f of data ?? []) await admin.auth.admin.deleteUser(f.user_id);
  return data?.length ?? 0;
}
