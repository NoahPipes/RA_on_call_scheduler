'use client';

import { ACADEMIC_PRESETS, findPreset, formatDate, type NamedRange } from '@ra/engine';
import { useState, useTransition } from 'react';
import { btnPrimary, btnSecondary, card, input, label } from '@/components/ui';
import { saveCalendarAction } from '../../actions';

type Props = { termId: string; breaks: NamedRange[]; finalsRanges: NamedRange[]; shiftHours: string; finalsShiftHours: string };

function RangeRows({ title, help, rows, setRows, defaultName }: { title: string; help: string; rows: NamedRange[]; setRows: (r: NamedRange[]) => void; defaultName: string }) {
  const set = (i: number, patch: Partial<NamedRange>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <fieldset>
      <legend className="font-medium">{title}</legend>
      <p className="text-sm text-slate-600">{help}</p>
      <div className="mt-2 space-y-2">
        {rows.length === 0 && <p className="text-sm text-slate-500">None.</p>}
        {rows.map((r, i) => (
          <div key={i} className="grid gap-2 rounded-xl bg-slate-50 p-2 md:grid-cols-[1fr_auto_auto_auto] md:items-end">
            <label className="text-xs text-slate-600">
              Name
              <input className={input} value={r.name} onChange={(e) => set(i, { name: e.target.value })} placeholder={defaultName} />
            </label>
            <label className="text-xs text-slate-600">
              First night
              <input type="date" className={input} value={r.start} onChange={(e) => set(i, { start: e.target.value, end: r.end && r.end >= e.target.value ? r.end : e.target.value })} />
            </label>
            <label className="text-xs text-slate-600">
              Last night
              <input type="date" className={input} value={r.end} min={r.start} onChange={(e) => set(i, { end: e.target.value })} />
            </label>
            <button type="button" className="min-h-11 rounded-lg px-3 text-sm text-red-700 hover:bg-red-50" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`Remove ${title.toLowerCase()} ${i + 1}`}>
              Remove
            </button>
          </div>
        ))}
      </div>
      <button type="button" className={`${btnSecondary} mt-2`} onClick={() => setRows([...rows, { name: defaultName, start: '', end: '' }])}>
        + Add
      </button>
    </fieldset>
  );
}

export function CalendarPanel(p: Props) {
  const [breaks, setBreaks] = useState<NamedRange[]>(p.breaks);
  const [finals, setFinals] = useState<NamedRange[]>(p.finalsRanges);
  const [hours, setHours] = useState(p.shiftHours);
  const [finalsHours, setFinalsHours] = useState(p.finalsShiftHours);
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | null>(null);
  const [pending, start] = useTransition();
  const load = (id: string) => {
    const preset = findPreset(id);
    if (!preset) return;
    if ((breaks.length || finals.length) && !window.confirm('Replace the breaks and finals weeks below with this calendar’s?')) return;
    setBreaks(preset.breaks.map((b) => ({ ...b })));
    setFinals(preset.finalsRanges.map((f) => ({ ...f })));
    setMsg(null);
  };
  return (
    <section className={card}>
      <h2 className="font-semibold">Academic calendar: breaks and finals week</h2>
      <p className="mt-1 text-sm text-slate-600">
        <b>Breaks</b> (fall/Thanksgiving recess, spring recess) are nights nobody is on call, so they are skipped entirely: no shifts, no picks, no blackouts. <b>Finals weeks</b> are scheduled as usual, but RAs see a flag that the shift is longer.
      </p>
      <label className={`${label} mt-3`}>
        Load from an academic calendar
        <select className={input} value="" onChange={(e) => load(e.target.value)}>
          <option value="">Choose…</option>
          {ACADEMIC_PRESETS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-1 text-xs text-slate-500">This only fills the lists below (it does not change the term dates). Check the dates against when your halls actually close and reopen, then Save.</p>
      <div className="mt-4 space-y-5">
        <RangeRows title="Breaks (not scheduled)" help="Nights in these ranges are skipped. The last night is the last night nobody is needed." rows={breaks} setRows={setBreaks} defaultName="Break" />
        <RangeRows title="Finals weeks (longer shift)" help="Nights in these ranges are flagged for RAs. The algorithm treats them like any other night." rows={finals} setRows={setFinals} defaultName="Finals week" />
        <div className="grid gap-3 md:grid-cols-2">
          <label className={label}>
            Usual shift hours
            <input className={input} value={hours} onChange={(e) => setHours(e.target.value)} placeholder="8pm–8am" />
          </label>
          <label className={label}>
            Finals-week shift hours
            <input className={input} value={finalsHours} onChange={(e) => setFinalsHours(e.target.value)} placeholder="5pm–8am" />
          </label>
          <p className="text-xs text-slate-500 md:col-span-2">These set the start and end times in the calendar (.ics) files, in Central time unless the server&apos;s APP_TIMEZONE says otherwise. Use a form like 8pm–8am. A shift that ends at or before its start runs into the next morning.</p>
        </div>
      </div>
      {msg?.error && <p role="alert" className="mt-3 text-sm text-red-700">{msg.error}</p>}
      {msg?.ok && <p role="status" className="mt-3 text-sm text-green-800">{msg.ok}</p>}
      <button
        type="button"
        className={`${btnPrimary} mt-4`}
        disabled={pending}
        onClick={() => start(async () => setMsg(await saveCalendarAction({ termId: p.termId, breaks, finalsRanges: finals, shiftHours: hours, finalsShiftHours: finalsHours })))}
      >
        {pending ? 'Saving…' : 'Save calendar'}
      </button>
      {breaks.some((b) => b.start) && <p className="mt-2 text-xs text-slate-500">Skipped: {breaks.filter((b) => b.start).map((b) => `${b.name || 'Break'} ${formatDate(b.start)} → ${b.end ? formatDate(b.end) : '?'}`).join('; ')}</p>}
    </section>
  );
}
