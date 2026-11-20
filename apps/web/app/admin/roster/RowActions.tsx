'use client';

import { useActionState } from 'react';
import { rosterRowAction, type RowState } from './actions';

type Props = { userId: string; name: string; active: boolean; role: 'admin' | 'ra'; isSelf: boolean };

const btn = 'min-h-11 rounded-lg border px-3 text-sm font-medium disabled:opacity-50';

export function RowActions({ userId, name, active, role, isSelf }: Props) {
  const [state, action, pending] = useActionState<RowState, FormData>(rosterRowAction, null);
  const confirmDelete = (e: React.FormEvent<HTMLFormElement>) => {
    const op = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    if (op === 'delete' && !window.confirm(`Delete ${name} and all their submissions? To keep their submissions, choose Deactivate instead.`)) {
      e.preventDefault();
    }
  };
  return (
    <form action={action} onSubmit={confirmDelete} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      {active ? (
        <button name="op" value="deactivate" disabled={pending || isSelf} className={`${btn} border-amber-300 text-amber-900 hover:bg-amber-50`}>
          Deactivate
        </button>
      ) : (
        <button name="op" value="activate" disabled={pending} className={`${btn} border-green-300 text-green-900 hover:bg-green-50`}>
          Reactivate
        </button>
      )}
      {role === 'ra' ? (
        <button name="op" value="promote" disabled={pending || !active} className={`${btn} border-slate-300 hover:bg-slate-50`}>
          Make admin
        </button>
      ) : (
        <button name="op" value="demote" disabled={pending} className={`${btn} border-slate-300 hover:bg-slate-50`}>
          Remove admin
        </button>
      )}
      <button name="op" value="delete" disabled={pending || isSelf} className={`${btn} border-red-300 text-red-800 hover:bg-red-50`}>
        Delete
      </button>
      {state?.error && <p role="alert" className="w-full text-sm text-red-700">{state.error}</p>}
    </form>
  );
}
