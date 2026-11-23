'use server';

import { requireUser } from '@/lib/auth/current';
import { createClient } from '@/lib/supabase/server';

export type FeedbackState = { error?: string; ok?: boolean } | null;

export async function sendFeedbackAction(_prev: FeedbackState, form: FormData): Promise<FeedbackState> {
  const user = await requireUser();
  const message = String(form.get('message') ?? '').trim();
  if (!message) return { error: 'Type your feedback first.' };
  if (message.length > 2000) return { error: 'That is a bit long: please keep it under 2,000 characters.' };
  const page = String(form.get('page') ?? '').slice(0, 300);
  const termId = String(form.get('termId') ?? '');
  const db = await createClient();
  const { error } = await db.from('feedback').insert({
    user_id: user.id,
    message,
    page,
    term_id: /^[0-9a-f-]{36}$/i.test(termId) ? termId : null,
  });
  return error ? { error: 'Could not send it. Please try again.' } : { ok: true };
}
