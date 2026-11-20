'use client';

import { useActionState } from 'react';
import { addRasAction, type AddState } from './actions';

export function AddForm() {
  const [state, action, pending] = useActionState<AddState, FormData>(addRasAction, null);
  return (
    <form action={action} className="rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="font-semibold">Add RAs</h2>
      <p className="mt-1 text-sm text-slate-600">
        One per line: <code>Name, email</code>. You can paste straight from a spreadsheet.
      </p>
      <textarea
        name="list"
        rows={5}
        required
        className="mt-3 block w-full rounded-xl border border-slate-300 p-3 font-mono text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
        placeholder={'Aaron Adams, aaron@umsystem.edu\nMaya Brooks, maya@missouri.edu'}
      />
      <button
        disabled={pending}
        className="mt-3 w-full rounded-xl bg-brand px-4 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-60 md:w-auto"
      >
        {pending ? 'Adding…' : 'Add to roster'}
      </button>
      {state && (
        <div className="mt-3 space-y-1 text-sm" role="status">
          {state.added.length > 0 && <p className="text-green-800">Added {state.added.length}: {state.added.join(', ')}</p>}
          {state.skipped.map((s) => (
            <p key={s} className="text-slate-600">Skipped: {s}</p>
          ))}
          {state.errors.map((s) => (
            <p key={s} className="text-red-700">{s}</p>
          ))}
        </div>
      )}
    </form>
  );
}
