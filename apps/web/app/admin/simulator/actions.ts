'use server';

import { findPreset, isValidISODate } from '@ra/engine';
import { simulate, type SimOptions } from '@ra/sim';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth/current';
import { addFakeRas } from '@/lib/sim/persist';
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
  if (opts.preset && !findPreset(opts.preset)) return { error: 'Unknown academic calendar.' };
  if ((opts.doubleDates ?? []).some((d) => !isValidISODate(d))) return { error: 'Double-night dates must look like 2026-09-05.' };
  const sim = simulate({ ...opts, engine: {} });
  const admin = createAdminClient();
  const db = await createClient();
  const presetLabel = findPreset(opts.preset)?.name;
  const { data: term, error } = await db
    .from('terms')
    .insert({
      name: `Sandbox${presetLabel ? ` ${presetLabel}` : ''} ${sim.ras.length} RAs · contention ${opts.contention} · seed ${opts.seed}`,
      start_date: sim.term.startDate,
      end_date: sim.term.endDate,
      status: 'generating',
      is_sandbox: true,
      settings: settingsToJson(sim.term),
    })
    .select('id')
    .single();
  if (error || !term) return { error: error?.message ?? 'Could not create the sandbox term.' };
  // Two-RA nights (and any other per-night override) belong to the term, so Generate and the editors see them.
  if (sim.overrides.length) {
    await admin.from('night_overrides').insert(
      sim.overrides.map((o) => ({ term_id: term.id, date: o.date, required_count: o.required ?? null })),
    );
  }
  const filled = await addFakeRas(admin, term.id, sim);
  if (filled.error) {
    await db.from('terms').delete().eq('id', term.id);
    return { error: filled.error };
  }
  redirect(`/admin/terms/${term.id}/generate`);
}
