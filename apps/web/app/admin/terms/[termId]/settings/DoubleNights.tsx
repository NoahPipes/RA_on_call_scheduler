'use client';

import { formatDate } from '@ra/engine';
import { useState, useTransition } from 'react';
import { btnPrimary, btnSecondary, card, input, label } from '@/components/ui';
import { setDoubleNightAction } from '../../actions';

type Props = { termId: string; start: string; end: string; doubles: { date: string; count: number }[] };

export function DoubleNights({ termId, start, end, doubles }: Props) {
  const [date, setDate] = useState('');
  const [count, setCount] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const apply = (d: string, c: number | null) =>
    run(async () => {
      const r = await setDoubleNightAction({ termId, date: d, count: c });
      setError(r.error ?? null);
      if (!r.error && c !== null) setDate('');
    });
  return (
    <section className={card}>
      <h2 className="font-semibold">Double-RA nights</h2>
      <p className="mt-1 text-sm text-slate-600">
        Nights that need more than one RA, such as the first home football game or move-in weekend. They count as extra shifts to share out, and each RA still works at most one slot per night.
      </p>
      <ul className="mt-3 divide-y divide-slate-100">
        {doubles.length === 0 && <li className="py-2 text-sm text-slate-500">No double nights yet.</li>}
        {doubles.map((d) => (
          <li key={d.date} className="flex items-center justify-between gap-2 py-2">
            <span>
              {formatDate(d.date)} <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">{d.count} RAs</span>
            </span>
            <button type="button" className="min-h-11 rounded-lg px-3 text-sm text-red-700 hover:bg-red-50" disabled={pending} onClick={() => apply(d.date, null)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid gap-2 md:grid-cols-[1fr_auto_auto] md:items-end">
        <label className={label}>
          Add a night
          <input type="date" className={input} min={start} max={end} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className={label}>
          RAs needed
          <select className={input} value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={btnPrimary} disabled={pending || !date} onClick={() => apply(date, count)}>
          Add
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <p className="mt-2 text-xs text-slate-500">You can also change a single night in the night editor below. Remember to re-check blackouts: a double night needs two RAs free.</p>
    </section>
  );
}
