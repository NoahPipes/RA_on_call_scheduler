'use server';

import { simulate } from '@ra/sim';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth/current';
import { addFakeRas, removeFakeRas } from '@/lib/sim/persist';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { loadMembers, loadOverrides, loadTerm } from '@/lib/term/load';
import { overridesOf, termSettingsOf } from '@/lib/term/settings';

export type PilotResult = { error?: string; message?: string };

/**
 * Pilot mode: a few real RAs, the rest fake. Sets the term's total headcount to
 * `totalRas` by (re)creating fake RAs for the empty spots. The fakes use the
 * term's real calendar (breaks, finals, double nights) and the pick counts that
 * come from the *total* headcount, so real RAs fill in exactly the form they'd
 * get in a full term.
 */
export async function fillWithFakeRasAction(input: { termId: string; totalRas: number; contention: number; seed: number }): Promise<PilotResult> {
  await requireAdmin();
  const db = await createClient();
  const admin = createAdminClient();
  const term = await loadTerm(db, input.termId);
  if (!term) return { error: 'Term not found.' };
  if (term.status === 'published') return { error: 'This term is already published.' };
  const total = Math.round(input.totalRas);
  if (!(total >= 2 && total <= 40)) return { error: 'Choose a total between 2 and 40 RAs.' };
  if (!(input.contention >= 0 && input.contention <= 1)) return { error: 'Contention must be between 0 and 1.' };

  const members = await loadMembers(admin, input.termId);
  const real = members.filter((m) => !m.isFake && m.active && m.participating);
  const removed = await removeFakeRas(admin, input.termId);
  const needed = total - real.length;
  if (needed < 0) return { error: `You already have ${real.length} real RAs in this term, which is more than ${total}. Raise the total.` };
  if (needed === 0) {
    revalidatePath(`/admin/terms/${input.termId}`, 'layout');
    return { message: `No fake RAs needed: the ${real.length} real RAs fill the term.${removed ? ` Removed ${removed} fake RA(s).` : ''}` };
  }

  const sim = simulate({
    ras: needed,
    pickCountRas: total,
    seed: Math.round(input.seed),
    contention: input.contention,
    term: termSettingsOf(term),
    overrides: overridesOf(await loadOverrides(db, input.termId)),
    avoidNames: real.map((m) => m.firstName),
    engine: {},
  });
  const bad = sim.ras.filter((r) => r.check.errors.length > 0);
  if (bad.length) return { error: `The fake RAs' forms didn't pass the form rules (${bad[0]!.check.errors[0]}). Check the term's blackout and pick settings.` };
  const res = await addFakeRas(admin, input.termId, sim);
  if (res.error) return { error: res.error };
  revalidatePath(`/admin/terms/${input.termId}`, 'layout');
  return { message: `Added ${res.added} fake RAs (${real.length} real + ${res.added} fake = ${total}). Each real RA will be asked for ${sim.counts.topPicks} top picks and ${sim.counts.backups} backups.` };
}

export async function removeFakeRasAction(termId: string): Promise<PilotResult> {
  await requireAdmin();
  const n = await removeFakeRas(createAdminClient(), termId);
  revalidatePath(`/admin/terms/${termId}`, 'layout');
  return { message: n ? `Removed ${n} fake RA(s). Real RAs' pick counts now follow the smaller headcount.` : 'There are no fake RAs in this term.' };
}
