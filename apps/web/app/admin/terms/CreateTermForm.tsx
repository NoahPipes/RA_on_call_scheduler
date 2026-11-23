'use client';

import { ACADEMIC_PRESETS, findPreset } from '@ra/engine';
import { useActionState, useState } from 'react';
import { DateTimeInput } from '@/components/LocalTime';
import { btnPrimary, card, input, label } from '@/components/ui';
import { createTermAction, type FormState } from './actions';

export function CreateTermForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createTermAction, null);
  const [preset, setPreset] = useState('');
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const chosen = findPreset(preset);
  const pick = (id: string) => {
    setPreset(id);
    const p = findPreset(id);
    if (p) {
      setName(p.name);
      setStart(p.start);
      setEnd(p.end);
    }
  };
  return (
    <form action={action} className={card}>
      <h2 className="font-semibold">New term</h2>
      <label className={`${label} mt-3`}>
        Start from an academic calendar (optional)
        <select name="preset" value={preset} onChange={(e) => pick(e.target.value)} className={input}>
          <option value="">None: enter dates myself</option>
          {ACADEMIC_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      {chosen && (
        <p className="mt-2 rounded-xl bg-sky-50 p-3 text-xs text-sky-900">
          Fills in the dates, {chosen.breaks.map((b) => `${b.name} (${b.start} → ${b.end}, not scheduled)`).join(', ')}, and{' '}
          {chosen.finalsRanges.map((f) => `${f.name} (${f.start} → ${f.end}, flagged as the longer finals shift)`).join(', ')}. You can edit all of it on the Settings tab.
        </p>
      )}
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <label className={label}>
          Name
          <input name="name" required className={input} placeholder="Fall 2026" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={label}>
          Submission deadline
          <DateTimeInput name="deadline" defaultIso={null} className={input} />
        </label>
        <label className={label}>
          First night
          <input type="date" name="start" required className={input} value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className={label}>
          Last night
          <input type="date" name="end" required className={input} value={end} onChange={(e) => setEnd(e.target.value)} />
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
