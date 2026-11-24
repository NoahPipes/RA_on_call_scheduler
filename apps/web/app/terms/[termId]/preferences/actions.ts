'use server';

import { checkSubmission, pickCounts } from '@ra/engine';
import { revalidatePath } from 'next/cache';
import type { Json } from '@/lib/database.types';
import { requireUser } from '@/lib/auth/current';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { loadMembers, loadOverrides, loadTerm, participatingCount } from '@/lib/term/load';
import { nightsOf, submissionsOpen, termSettingsOf } from '@/lib/term/settings';

export type SubmissionPayload = { top: string[]; backup: string[]; blackout: string[]; comment: string };
export type SaveResult = { ok: boolean; message: string; errors: string[]; submitted: boolean };

export async function saveSubmissionAction(termId: string, payload: SubmissionPayload, submit: boolean): Promise<SaveResult> {
  const user = await requireUser();
  const db = await createClient();
  const admin = createAdminClient();
  const term = await loadTerm(db, termId);
  if (!term) return { ok: false, message: 'Term not found.', errors: [], submitted: false };
  if (!submissionsOpen(term)) return { ok: false, message: 'Submissions for this term are closed.', errors: [], submitted: false };

  const settings = termSettingsOf(term);
  const nights = nightsOf(term, await loadOverrides(db, termId));
  const valid = new Set(nights.map((n) => n.date));
  const clean = (xs: unknown) => [...new Set(Array.isArray(xs) ? xs.map(String) : [])].filter((d) => valid.has(d));
  const sub = {
    top: clean(payload.top),
    backup: clean(payload.backup),
    blackout: clean(payload.blackout),
    comment: String(payload.comment ?? '').slice(0, Math.max(settings.commentMaxLength, 0)),
  };
  const counts = pickCounts(settings, nights, participatingCount(await loadMembers(admin, termId)));
  const check = checkSubmission(sub, nights, counts, settings);
  // A day can be only one kind; keep the first kind if the browser sent duplicates.
  const seen = new Set<string>();
  const rows: { term_id: string; user_id: string; date: string; kind: 'top' | 'backup' | 'blackout' }[] = [];
  for (const kind of ['top', 'backup', 'blackout'] as const) {
    for (const date of sub[kind]) if (!seen.has(date)) (seen.add(date), rows.push({ term_id: termId, user_id: user.id, date, kind }));
  }

  // Save (always, so nothing is lost), via the RA's own session: RLS applies.
  const del = await db.from('preferences').delete().eq('term_id', termId).eq('user_id', user.id);
  if (del.error) return { ok: false, message: del.error.message, errors: [], submitted: false };
  if (rows.length) {
    const ins = await db.from('preferences').insert(rows);
    if (ins.error) return { ok: false, message: ins.error.message, errors: [], submitted: false };
  }
  const { data: existing } = await db.from('comments').select('text').eq('term_id', termId).eq('user_id', user.id).maybeSingle();
  const commentChanged = (existing?.text ?? '') !== sub.comment;
  if (commentChanged) {
    const up = await db.from('comments').upsert({ term_id: termId, user_id: user.id, text: sub.comment });
    if (up.error) return { ok: false, message: up.error.message, errors: [], submitted: false };
  }

  const canSubmit = submit && check.errors.length === 0;
  await db.rpc('set_submitted', { t: termId, submitted: canSubmit });

  revalidatePath(`/terms/${termId}/preferences`);
  revalidatePath('/');
  if (submit && !canSubmit) {
    return { ok: false, message: 'Saved as a draft, but not submitted yet:', errors: check.errors, submitted: false };
  }
  return { ok: true, message: canSubmit ? 'Submitted! You can still edit until the deadline.' : 'Draft saved.', errors: [], submitted: canSubmit };
}
