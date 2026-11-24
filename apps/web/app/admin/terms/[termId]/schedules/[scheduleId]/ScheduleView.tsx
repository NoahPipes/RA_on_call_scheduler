'use client';

import { formatDate, type Assignments, type EngineInput } from '@ra/engine';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { MonthCalendar, dayOfMonth } from '@/components/MonthCalendar';
import { btnPrimary, btnSecondary, card } from '@/components/ui';
import type { CommentAnalysis } from '@/lib/comments/score';
import { differingNights, summarize } from '@/lib/schedule/summary';
import { publishAction, saveEditsAction } from '../../run-actions';
import { RaOutcomes } from './RaOutcomes';

type Props = {
  termId: string;
  scheduleId: string;
  rank: number;
  published: boolean;
  input: EngineInput;
  initial: Assignments;
  /** Comment points and the AI's per-comment analysis, as saved with this schedule. */
  commentScore: number;
  analysis: CommentAnalysis | null;
  compare: { id: string; rank: number; assignments: Assignments; commentScore: number; analysis: CommentAnalysis | null } | null;
  fullNames: Record<string, string>;
  initialView: 'calendar' | 'ra';
  finalsShiftHours: string;
};
const STATUS_CLS = { met: 'bg-green-100 text-green-900', partial: 'bg-amber-100 text-amber-900', missed: 'bg-red-100 text-red-900', not_applicable: 'bg-slate-100 text-slate-700' };
const honoured = (a: CommentAnalysis | null) => (a ? `${a.items.filter((i) => i.status === 'met').length}/${a.items.filter((i) => i.applicable).length}` : '–');

export function ScheduleView({ termId, scheduleId, rank, published, input, initial, commentScore, analysis, compare, fullNames, initialView, finalsShiftHours }: Props) {
  const router = useRouter();
  const [assignments, setAssignments] = useState<Assignments>(initial);
  const [editing, setEditing] = useState(false);
  const [view, setView] = useState<'calendar' | 'ra'>(initialView);
  const [selected, setSelected] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string>('');
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const sum = useMemo(() => summarize(input, assignments), [input, assignments]);
  const other = useMemo(() => (compare ? summarize(input, compare.assignments) : null), [input, compare]);
  const diff = useMemo(() => (compare ? differingNights(assignments, compare.assignments) : new Set<string>()), [assignments, compare]);
  const nightByDate = useMemo(() => new Map(input.nights.map((n) => [n.date, n])), [input]);
  const raById = useMemo(() => new Map(input.ras.map((r) => [r.id, r])), [input]);
  const name = (id: string) => raById.get(id)?.name ?? '?';
  const badNights = new Set(sum.violations.map((v) => v.date).filter(Boolean));
  const dirty = JSON.stringify(assignments) !== JSON.stringify(initial);
  const start = input.nights[0]?.date ?? '';
  const end = input.nights[input.nights.length - 1]?.date ?? '';
  const kindFor = (raId: string, d: string) => {
    const r = raById.get(raId);
    return r?.top.includes(d) ? 'T' : r?.backup.includes(d) ? 'B' : r?.blackout.includes(d) ? 'X' : '';
  };

  const toggle = (d: string, raId: string) => {
    setAssignments((a) => {
      const cur = a[d] ?? [];
      const next = cur.includes(raId) ? cur.filter((x) => x !== raId) : [...cur, raId];
      return { ...a, [d]: next.sort() };
    });
  };
  const save = (asCopy: boolean) =>
    startTransition(async () => {
      const r = await saveEditsAction(scheduleId, assignments, asCopy);
      if ('error' in r && r.error) return setMsg(r.error);
      setMsg(`Saved.${r.warnings?.length ? ` Still breaks ${r.warnings.length} rule(s).` : ''}`);
      setEditing(false);
      if (asCopy && r.id) router.push(`/admin/terms/${termId}/schedules/${r.id}`);
      else router.refresh();
    });
  const publish = (yes: boolean) =>
    startTransition(async () => {
      const r = await publishAction(scheduleId, yes);
      setMsg('error' in r && r.error ? r.error : yes ? 'Published! RAs can now see it.' : 'Unpublished.');
      router.refresh();
    });

  const stat = (label: string, a: number | string, b?: number | string) => (
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="font-semibold">
        {a}
        {b !== undefined && <span className="ml-2 text-sm font-normal text-slate-500">vs {b}</span>}
      </p>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">
          Schedule #{rank} {published && <span className="ml-2 rounded bg-green-100 px-2 py-0.5 text-sm text-green-900">Published</span>}
          {compare && <span className="ml-2 text-base font-normal text-slate-600">compared with #{compare.rank}</span>}
        </h2>
        <div className="flex flex-wrap gap-2">
          {!editing ? (
            <button type="button" className={btnSecondary} onClick={() => (setView('calendar'), setEditing(true))}>Edit by hand</button>
          ) : (
            <>
              <button type="button" className={btnSecondary} disabled={pending || !dirty} onClick={() => save(true)}>Save as new schedule</button>
              <button type="button" className={btnSecondary} disabled={pending || !dirty} onClick={() => save(false)}>Save changes</button>
              <button type="button" className={btnSecondary} onClick={() => (setAssignments(initial), setEditing(false), setSelected(null))}>Discard</button>
            </>
          )}
          {published ? (
            <button type="button" className={btnSecondary} disabled={pending} onClick={() => publish(false)}>Unpublish</button>
          ) : (
            <button type="button" className={btnPrimary} disabled={pending || dirty || sum.violations.length > 0} onClick={() => publish(true)}>Publish</button>
          )}
          <Link className={btnSecondary} href={`/print/${scheduleId}`} target="_blank">Print view</Link>
        </div>
      </div>
      {msg && <p role="status" className="rounded-xl bg-sky-50 p-3 text-sm">{msg}</p>}

      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {stat('Total score', (sum.baseScore + commentScore).toFixed(0), other && compare ? (other.baseScore + compare.commentScore).toFixed(0) : undefined)}
        {stat('Top picks (fewest per RA)', `${sum.topsGranted} (${sum.minTops})`, other ? `${other.topsGranted} (${other.minTops})` : undefined)}
        {stat('Backups', sum.backups, other?.backups)}
        {stat('Neutral nights', sum.neutrals, other?.neutrals)}
        {stat('Comments honoured', honoured(analysis), compare ? honoured(compare.analysis) : undefined)}
      </div>

      {analysis && analysis.status !== 'scored' && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Comments weren&apos;t scored for this schedule ({analysis.error ?? 'unknown reason'}), so its total is the base score only. Use “Re-score comments” on the Results page.</p>
      )}
      {dirty && <p className="rounded-xl bg-sky-50 p-3 text-sm">Comment points shown are from the saved version; they are scored again by AI when you save.</p>}

      {sum.violations.length > 0 && (
        <div className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
          <p className="font-semibold">Breaks {sum.violations.length} hard rule(s):</p>
          {sum.violations.slice(0, 12).map((v, i) => <p key={i}>• {v.message}</p>)}
        </div>
      )}

      <div className="inline-flex rounded-xl bg-slate-200 p-1" role="tablist" aria-label="View">
        {([['calendar', 'Calendar'], ['ra', 'What each RA got']] as const).map(([v, l]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            disabled={editing && v === 'ra'}
            className={`min-h-11 rounded-lg px-4 text-sm font-medium ${view === v ? 'bg-white shadow-sm' : 'text-slate-600'} disabled:opacity-40`}
          >
            {l}
          </button>
        ))}
      </div>

      {view === 'ra' && <RaOutcomes input={input} assignments={assignments} fullNames={fullNames} finalsShiftHours={finalsShiftHours} />}

      {view === 'calendar' && (
      <section className={card}>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <label>
            Highlight RA:{' '}
            <select value={highlight} onChange={(e) => setHighlight(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 px-2">
              <option value="">Nobody</option>
              {input.ras.map((r) => <option key={r.id} value={r.id}>{fullNames[r.id] ?? r.name}</option>)}
            </select>
          </label>
          {compare && <span className="rounded bg-yellow-100 px-2 py-1">Yellow = different from #{compare.rank} ({diff.size} nights)</span>}
          {editing && <span className="rounded bg-sky-100 px-2 py-1">Tap a night to change who works it.</span>}
        </div>
        <MonthCalendar
          start={start}
          end={end}
          renderDay={(d, inRange) => {
            const n = nightByDate.get(d);
            if (!inRange || !n) return <div className="flex h-14 items-start justify-center pt-1 text-xs text-slate-300">{dayOfMonth(d)}</div>;
            const ids = assignments[d] ?? [];
            const hl = highlight && ids.includes(highlight);
            return (
              <button
                type="button"
                onClick={() => editing && setSelected(d)}
                className={`flex h-14 w-full flex-col items-center overflow-hidden rounded-lg px-0.5 pt-1 text-[11px] leading-tight ring-1 ${badNights.has(d) ? 'ring-2 ring-red-600' : 'ring-slate-200'} ${hl ? 'bg-brand text-white' : diff.has(d) ? 'bg-yellow-100' : n.isWeekend ? 'bg-amber-50' : 'bg-white'} ${selected === d ? 'outline outline-2 outline-brand' : ''}`}
              >
                <span className="text-slate-400">
                  {dayOfMonth(d)}
                  {n.finals && <span title="Finals week: longer shift" className="ml-1 rounded bg-amber-500 px-1 text-[8px] font-bold text-white">F</span>}
                </span>
                {ids.map((id) => <span key={id} className="w-full truncate">{name(id)}</span>)}
                {compare && diff.has(d) && <span className="w-full truncate text-slate-500">({(compare.assignments[d] ?? []).map(name).join(', ')})</span>}
              </button>
            );
          }}
        />
      </section>
      )}

      {editing && selected && nightByDate.get(selected) && (
        <section className={`${card} fixed inset-x-0 bottom-0 z-20 max-h-[60dvh] overflow-y-auto rounded-b-none md:static md:rounded-2xl`}>
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">
              {formatDate(selected)}: needs {nightByDate.get(selected)!.required}
            </h3>
            <button type="button" className={btnSecondary} onClick={() => setSelected(null)}>Done</button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
            {input.ras.map((r) => {
              const on = (assignments[selected] ?? []).includes(r.id);
              const k = kindFor(r.id, selected);
              return (
                <label key={r.id} className={`flex min-h-11 items-center gap-2 rounded-lg border px-2 text-sm ${on ? 'border-brand bg-brand/10' : ''}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(selected, r.id)} />
                  <span className="truncate">{r.name}</span>
                  <span className="ml-auto text-xs text-slate-500">{sum.perRa[r.id]?.shifts ?? 0} · {k}</span>
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-500">Number = that RA&apos;s shift count now. T/B/X = their top pick / backup / blackout for this night.</p>
        </section>
      )}

      <section className={card}>
        <h3 className="font-semibold">Per RA</h3>
        <div className="-mx-5 mt-2 overflow-x-auto px-5">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-slate-500">
              <tr><th className="py-2">RA</th><th>Shifts</th><th>Weekends</th><th>Tops</th><th>Backups</th><th>Neutral</th><th>Comments (AI)</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {input.ras.map((r) => {
                const s = sum.perRa[r.id]!;
                const mine = analysis?.items.filter((x) => x.raId === r.id) ?? [];
                return (
                  <tr key={r.id}>
                    <td className="py-2">{fullNames[r.id] ?? r.name}{s.extraShift && <span title="Carries an extra shift"> *</span>}</td>
                    <td>{s.shifts}</td>
                    <td>{s.weekendShifts}</td>
                    <td>{s.topsGranted}/{s.topsRequested}</td>
                    <td>{s.backupsGranted}</td>
                    <td>{s.neutrals}</td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {mine.map((x) => (
                          <span key={x.raId} className={`rounded px-1.5 py-0.5 text-xs ${STATUS_CLS[x.status]}`} title={x.reason}>
                            {x.applicable ? `${Math.round(x.satisfaction * 100)}% · ${x.points.toFixed(1)} pts` : 'nothing to score'} — {x.reason}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">* carries an extra shift. Comment colours: green = honoured, amber = partly, red = missed (hover for the AI's reason).</p>
      </section>
    </div>
  );
}
