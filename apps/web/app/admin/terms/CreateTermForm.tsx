'use client';

import { useActionState } from 'react';
import { DateTimeInput } from '@/components/LocalTime';
import { btnPrimary, card, input, label } from '@/components/ui';
import { createTermAction, type FormState } from './actions';

export function CreateTermForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createTermAction, null);
  return (
    <form action={action} className={card}>
      <h2 className="font-semibold">New term</h2>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <label className={label}>
          Name
          <input name="name" required className={input} placeholder="Fall 2026" />
        </label>
        <label className={label}>
          Submission deadline
          <DateTimeInput name="deadline" defaultIso={null} className={input} />
        </label>
        <label className={label}>
          First night
          <input type="date" name="start" required className={input} />
        </label>
        <label className={label}>
          Last night
          <input type="date" name="end" required className={input} />
        </label>
      </div>
      {state?.error && <p role="alert" className="mt-2 text-sm text-red-700">{state.error}</p>}
      <button className={`${btnPrimary} mt-4`} disabled={pending}>
        {pending ? 'Creating…' : 'Create term'}
      </button>
      <p className="mt-2 text-xs text-slate-500">All active RAs are added. You can change members and every setting next.</p>
    </form>
  );
}
