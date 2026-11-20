'use client';

import { deleteTermAction } from '../../actions';

export function DeleteTerm({ termId, name, sandbox }: { termId: string; name: string; sandbox: boolean }) {
  return (
    <form
      action={deleteTermAction}
      onSubmit={(e) => {
        if (!window.confirm(`Delete “${name}” and everything in it (preferences, comments, runs, schedules)?${sandbox ? ' Its fake RAs are deleted too.' : ''}`)) e.preventDefault();
      }}
      className="rounded-2xl border border-red-200 bg-white p-5"
    >
      <input type="hidden" name="termId" value={termId} />
      <h2 className="font-semibold text-red-800">Danger zone</h2>
      <p className="mt-1 text-sm text-slate-600">Deleting a term can&apos;t be undone. The roster is not affected{sandbox ? ' (except this sandbox’s fake RAs)' : ''}.</p>
      <button className="mt-3 min-h-11 rounded-xl border border-red-300 px-4 font-medium text-red-800 hover:bg-red-50">Delete this term</button>
    </form>
  );
}
