'use client';

import { formatDate, weekdayOf, type Night } from '@ra/engine';
import { useState, useTransition } from 'react';
import { MonthCalendar, dayOfMonth } from '@/components/MonthCalendar';
import { btnPrimary, btnSecondary, card, input, label } from '@/components/ui';
import type { OverrideRow } from '@/lib/term/settings';
import { saveOverrideAction } from '../../actions';

type Props = {
  termId: string;
  start: string;
  end: string;
  nights: Night[];
  overrides: OverrideRow[];
  defaultRequired: number;
  weekendWeekdays: number[];
  people: { id: string; name: string }[];
};

export function NightEditor({ termId, start, end, nights, overrides, defaultRequired, weekendWeekdays, people }: Props) {
  const [sel, setSel] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const byDate = new Map(nights.map((n) => [n.date, n]));
  const ovByDate = new Map(overrides.map((o) => [o.date, o]));
  const o = sel ? ovByDate.get(sel) : undefined;
  const [required, setRequired] = useState<string>('default');
  const [weekend, setWeekend] = useState<string>('default');
  const [locked, setLocked] = useState<string[]>([]);
  const [forbidden, setForbidden] = useState<string[]>([]);
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? 'someone';

  const open = (d: string) => {
    const ov = ovByDate.get(d);
    setSel(d);
    setError(null);
    setRequired(ov?.required_count === null || ov?.required_count === undefined ? 'default' : String(ov.required_count));
    setWeekend(ov?.is_weekend === null || ov?.is_weekend === undefined ? 'default' : ov.is_weekend ? 'yes' : 'no');
    setLocked(ov?.locked_user_ids ?? []);
    setForbidden(ov?.forbidden_user_ids ?? []);
  };
  const save = (reset = false) =>
    startTransition(async () => {
      const res = await saveOverrideAction({
        termId,
        date: sel!,
        required: reset || required === 'default' ? null : Number(required),
        isWeekend: reset || weekend === 'default' ? null : weekend === 'yes',
        locked: reset ? [] : locked,
        forbidden: reset ? [] : forbidden,
      });
      if (res.error) setError(res.error);
      else setSel(null);
    });

  return (
    <section className={card}>
      <h2 className="font-semibold">Nights</h2>
      <p className="mt-1 text-sm text-slate-600">
        Tap a night to exclude it, change how many RAs it needs, mark it weekend, or lock / forbid an RA. Gray = excluded, ×2 = two RAs,
        shaded = weekend, 🔒 = locked.
      </p>
      <div className="mt-4">
        <MonthCalendar
          start={start}
          end={end}
          renderDay={(d, inRange) => {
            if (!inRange) return <div className="h-11 rounded-lg text-center text-xs leading-[2.75rem] text-slate-300">{dayOfMonth(d)}</div>;
            const n = byDate.get(d);
            const ov = ovByDate.get(d);
            return (
              <button
                type="button"
                onClick={() => open(d)}
                className={`h-11 w-full rounded-lg text-sm ${!n ? 'bg-slate-200 text-slate-400 line-through' : n.isWeekend ? 'bg-amber-50' : 'bg-white'} ${sel === d ? 'ring-2 ring-brand' : 'ring-1 ring-slate-200'}`}
              >
                {dayOfMonth(d)}
                {n && n.required > 1 && <sup>×{n.required}</sup>}
                {n?.finals && <sup className="ml-0.5 text-amber-700">F</sup>}
                {(ov?.locked_user_ids?.length ?? 0) > 0 && <span className="text-[10px]">🔒</span>}
              </button>
            );
          }}
        />
      </div>
      {sel && (
        <div className="fixed inset-x-0 bottom-0 z-20 max-h-[70dvh] overflow-y-auto rounded-t-2xl border-t bg-white p-5 shadow-2xl md:static md:mt-6 md:rounded-2xl md:border md:shadow-none">
          <h3 className="font-semibold">{formatDate(sel)}</h3>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <label className={label}>
              RAs needed
              <select value={required} onChange={(e) => setRequired(e.target.value)} className={input}>
                <option value="default">Default ({defaultRequired})</option>
                <option value="0">0: excluded (hall office covers it)</option>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              Counts as weekend?
              <select value={weekend} onChange={(e) => setWeekend(e.target.value)} className={input}>
                <option value="default">Default ({weekendWeekdays.includes(weekdayOf(sel)) ? 'yes' : 'no'})</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </label>
            <label className={label}>
              Must work this night (lock)
              <select
                value={locked[0] ?? ''}
                onChange={(e) => setLocked(e.target.value ? [e.target.value] : [])}
                className={input}
              >
                <option value="">Nobody</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend className={label}>Can&apos;t work this night (forbid)</legend>
              <div className="mt-1 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                {people.map((p) => (
                  <label key={p.id} className="flex min-h-9 items-center gap-1 rounded-lg border px-2 text-sm">
                    <input
                      type="checkbox"
                      checked={forbidden.includes(p.id)}
                      onChange={(e) => setForbidden((f) => (e.target.checked ? [...f, p.id] : f.filter((x) => x !== p.id)))}
                    />
                    {p.name}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          {o && (o.locked_user_ids.length > 1) && (
            <p className="mt-2 text-xs text-slate-500">Also locked: {o.locked_user_ids.slice(1).map(nameOf).join(', ')}</p>
          )}
          {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={pending} onClick={() => save()}>
              Save night
            </button>
            <button type="button" className={btnSecondary} disabled={pending} onClick={() => save(true)}>
              Reset to default
            </button>
            <button type="button" className={btnSecondary} onClick={() => setSel(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
