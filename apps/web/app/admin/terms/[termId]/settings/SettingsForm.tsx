'use client';

import type { TermSettings } from '@ra/engine';
import { useActionState } from 'react';
import { DateTimeInput } from '@/components/LocalTime';
import { btnPrimary, card, input, label } from '@/components/ui';
import type { TermRow } from '@/lib/term/settings';
import { saveSettingsAction, type FormState } from '../../actions';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SettingsForm({ term, settings, people }: { term: TermRow; settings: TermSettings; people: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSettingsAction, null);
  return (
    <form action={action} className={card}>
      <input type="hidden" name="termId" value={term.id} />
      <h2 className="font-semibold">Term settings</h2>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <label className={label}>
          Name
          <input name="name" defaultValue={term.name} required className={input} />
        </label>
        <label className={label}>
          Status
          <select name="status" defaultValue={term.status} className={input}>
            <option value="draft">Draft: hidden from RAs</option>
            <option value="collecting">Collecting: RAs submit preferences</option>
            <option value="generating">Generating: RA edits locked</option>
            <option value="published">Published</option>
          </select>
        </label>
        <label className={label}>
          First night
          <input type="date" name="start" defaultValue={term.start_date} required className={input} />
        </label>
        <label className={label}>
          Last night
          <input type="date" name="end" defaultValue={term.end_date} required className={input} />
        </label>
        <label className={label}>
          Submission deadline (your time zone)
          <DateTimeInput name="deadline" defaultIso={term.submission_deadline} className={input} />
        </label>
        <label className={label}>
          RAs per night (default)
          <input type="number" name="defaultRequired" min={1} max={10} defaultValue={settings.defaultRequired} className={input} />
        </label>
        <fieldset className="md:col-span-2">
          <legend className={label}>Weekend nights (start days)</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {DAYS.map((d, i) => (
              <label key={d} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3">
                <input type="checkbox" name="weekendWeekdays" value={i} defaultChecked={settings.weekendWeekdays.includes(i as 0)} />
                {d}
              </label>
            ))}
          </div>
        </fieldset>
        <label className={label}>
          Weekend nights per RA (&quot;auto&quot; = split evenly)
          <input name="weekendQuota" defaultValue={String(settings.weekendQuota)} className={input} />
        </label>
        <label className={label}>
          Minimum days between shifts (2 = no back-to-back)
          <input type="number" name="minGapDays" min={1} max={14} defaultValue={settings.minGapDays} className={input} />
        </label>
        <label className={label}>
          Extra top picks (top picks = shifts per RA + this)
          <input type="number" name="topPicksExtra" min={0} max={30} defaultValue={settings.topPicksExtra} className={input} />
        </label>
        <label className={label}>
          Backups per RA (&quot;same_as_top&quot; or a number)
          <input name="backupsPerRa" defaultValue={String(settings.backupsPerRa)} className={input} />
        </label>
        <label className={label}>
          Blackout days: minimum
          <input type="number" name="blackoutMin" min={0} defaultValue={settings.blackoutMin} className={input} />
        </label>
        <label className={label}>
          Blackout days: maximum
          <input type="number" name="blackoutMax" min={0} defaultValue={settings.blackoutMax} className={input} />
        </label>
        <label className={label}>
          Comment length limit (characters)
          <input type="number" name="commentMaxLength" min={0} max={2000} defaultValue={settings.commentMaxLength} className={input} />
        </label>
        <fieldset className="md:col-span-2">
          <legend className={label}>When shifts don&apos;t divide evenly, give the extra shift to (optional)</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {people.map((p) => (
              <label key={p.id} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm">
                <input type="checkbox" name="extraShiftPins" value={p.id} defaultChecked={settings.extraShiftPins.includes(p.id)} />
                {p.name}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <p className="mt-3 text-xs text-slate-500">Score weights and the generator&apos;s time budget are on the Generate tab (Advanced).</p>
      {state?.error && <p role="alert" className="mt-3 text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p role="status" className="mt-3 text-sm text-green-800">{state.ok}</p>}
      <button className={`${btnPrimary} mt-4`} disabled={pending}>
        {pending ? 'Saving…' : 'Save settings'}
      </button>
    </form>
  );
}
