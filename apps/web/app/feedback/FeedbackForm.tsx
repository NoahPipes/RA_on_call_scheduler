'use client';

import { useActionState } from 'react';
import { btnPrimary, input } from '@/components/ui';
import { sendFeedbackAction, type FeedbackState } from './actions';

export function FeedbackForm({ page, termId }: { page: string; termId: string }) {
  const [state, action, pending] = useActionState<FeedbackState, FormData>(sendFeedbackAction, null);
  if (state?.ok) {
    return (
      <p role="status" className="rounded-xl bg-green-50 p-4 text-green-900">
        Thank you! Your feedback was sent to the hall director.
      </p>
    );
  }
  return (
    <form action={action}>
      <input type="hidden" name="page" value={page} />
      <input type="hidden" name="termId" value={termId} />
      <label className="block text-sm font-medium text-slate-700" htmlFor="message">
        What was confusing, broken, or could be better?
      </label>
      <textarea id="message" name="message" rows={6} maxLength={2000} required className={`${input} p-3`} placeholder="e.g. I couldn't tell whether my picks had saved…" />
      {page && <p className="mt-1 text-xs text-slate-500">About the page: {page}</p>}
      {state?.error && <p role="alert" className="mt-2 text-sm text-red-700">{state.error}</p>}
      <button className={`${btnPrimary} mt-3`} disabled={pending}>
        {pending ? 'Sending…' : 'Send feedback'}
      </button>
    </form>
  );
}
