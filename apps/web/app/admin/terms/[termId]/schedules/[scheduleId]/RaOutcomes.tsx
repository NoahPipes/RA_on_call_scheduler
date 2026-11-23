'use client';

import { formatDate, type Assignments, type EngineInput } from '@ra/engine';
import { useMemo, useState } from 'react';
import { card } from '@/components/ui';
import { OUTCOME_LABEL, OUTCOME_ORDER, outcomesByRa, totals, type Outcome } from '@/lib/schedule/outcomes';

const CHIP: Record<Outcome, string> = {
  top: 'bg-green-600 text-white',
  backup: 'bg-blue-600 text-white',
  neutral: 'bg-slate-200 text-slate-800',
  blackout: 'bg-red-600 text-white',
};
const LETTER: Record<Outcome, string> = { top: 'T', backup: 'B', neutral: 'N', blackout: 'X' };

type Props = { input: EngineInput; assignments: Assignments; fullNames: Record<string, string>; finalsShiftHours: string };

/** One card per RA: every night they work, coloured by what it was to them. */
export function RaOutcomes({ input, assignments, fullNames, finalsShiftHours }: Props) {
  const [focus, setFocus] = useState<Outcome | null>(null);
  const rows = useMemo(() => outcomesByRa(input, assignments, (id) => fullNames[id] ?? input.ras.find((r) => r.id === id)?.name ?? id), [input, assignments, fullNames]);
  const sum = totals(rows);
  const nightByDate = useMemo(() => new Map(input.nights.map((n) => [n.date, n])), [input]);
  const pct = (n: number) => (sum.shifts ? `${Math.round((100 * n) / sum.shifts)}%` : '–');

  return (
    <section className={card}>
      <h3 className="font-semibold">What each RA got</h3>
      <p className="mt-1 text-sm text-slate-600">
        Every night an RA works, coloured by how they marked it. Tap a category to highlight it.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4" role="group" aria-label="Highlight a category">
        {OUTCOME_ORDER.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={focus === o}
            onClick={() => setFocus(focus === o ? null : o)}
            className={`rounded-xl bg-white p-3 text-left ring-1 ${focus === o ? 'ring-4 ring-brand/40' : 'ring-slate-200'}`}
          >
            <span className={`inline-block rounded px-1.5 text-xs font-bold ${CHIP[o]}`}>{LETTER[o]}</span>
            <span className="ml-2 text-sm font-medium">{OUTCOME_LABEL[o]}</span>
            <span className="mt-1 block text-lg font-semibold">
              {sum[o]} <span className="text-sm font-normal text-slate-500">of {sum.shifts} ({pct(sum[o])})</span>
            </span>
            {o === 'blackout' && <span className="text-xs text-slate-500">{sum.blackout === 0 ? 'None: no one works a blackout day' : 'Breaks a hard rule!'}</span>}
            {o === 'top' && <span className="text-xs text-slate-500">{sum.topsRequested} top picks requested</span>}
          </button>
        ))}
      </div>

      <ul className="mt-4 divide-y divide-slate-100">
        {rows.map((r) => (
          <li key={r.id} className="py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="font-medium">
                {r.name} <span className="text-sm font-normal text-slate-500">{r.shifts.length} shifts</span>
              </p>
              <p className="text-xs text-slate-600">
                <b className="text-green-700">{r.counts.top}</b> top of {r.topsRequested} · <b className="text-blue-700">{r.counts.backup}</b> backup ·{' '}
                <b>{r.counts.neutral}</b> neutral · <b className={r.counts.blackout ? 'text-red-700' : ''}>{r.counts.blackout}</b> blacked out
                <span className="text-slate-400"> ({r.blackoutsMarked} blackout days marked)</span>
              </p>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {r.shifts.map((s) => {
                const night = nightByDate.get(s.date);
                const dim = focus !== null && focus !== s.outcome;
                return (
                  <span
                    key={s.date}
                    title={`${formatDate(s.date)}: ${OUTCOME_LABEL[s.outcome]}${night?.finals ? ` (finals week, ${finalsShiftHours})` : ''}${night && night.required > 1 ? ` (${night.required} RAs)` : ''}`}
                    className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs ${CHIP[s.outcome]} ${dim ? 'opacity-25' : ''}`}
                  >
                    <b>{LETTER[s.outcome]}</b>
                    {formatDate(s.date)}
                    {night?.finals && <span className="rounded bg-amber-500 px-1 text-[9px] font-bold text-white">F</span>}
                    {night && night.required > 1 && <span className="rounded bg-purple-700 px-1 text-[9px] font-bold text-white">×{night.required}</span>}
                  </span>
                );
              })}
            </div>
            {r.topsMissed.length > 0 && (
              <p className="mt-2 text-xs text-slate-600">
                <span className="font-medium">Top picks not granted ({r.topsMissed.length}):</span>{' '}
                {r.topsMissed.map((d) => (
                  <span key={d} className="mr-1.5 inline-block rounded border border-green-600 px-1.5 text-green-800">
                    {formatDate(d)}
                  </span>
                ))}
              </p>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-slate-500">T = top pick, B = backup, N = neutral (marked neither), X = a night they blacked out. F = finals-week shift, ×2 = two-RA night.</p>
    </section>
  );
}
