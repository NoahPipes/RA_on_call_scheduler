'use client';

import { breakOn, checkSubmission, formatDate, type NamedRange, type Night, type PickCounts } from '@ra/engine';
import { useMemo, useState, useTransition } from 'react';
import { LocalTime } from '@/components/LocalTime';
import { MonthCalendar, dayOfMonth } from '@/components/MonthCalendar';
import { btnPrimary, btnSecondary, card } from '@/components/ui';
import { saveSubmissionAction, type SaveResult, type SubmissionPayload } from './actions';

type Kind = 'top' | 'backup' | 'blackout';
type Mode = Kind | 'clear';

const MODES: { mode: Mode; label: string; cls: string }[] = [
  { mode: 'top', label: 'Top pick', cls: 'bg-green-600 text-white' },
  { mode: 'backup', label: 'Backup', cls: 'bg-blue-600 text-white' },
  { mode: 'blackout', label: 'Blackout', cls: 'bg-slate-600 text-white' },
  { mode: 'clear', label: 'Clear', cls: 'bg-white text-slate-800 ring-1 ring-slate-300' },
];
const DAY_STYLE: Record<Kind, string> = {
  top: 'bg-green-600 text-white',
  backup: 'bg-blue-600 text-white',
  blackout: 'bg-slate-400 text-white line-through',
};
const LETTER: Record<Kind, string> = { top: 'T', backup: 'B', blackout: 'X' };

type Props = {
  termId: string;
  start: string;
  end: string;
  nights: Night[];
  counts: PickCounts;
  minGapDays: number;
  commentMaxLength: number;
  deadline: string | null;
  open: boolean;
  submittedAt: string | null;
  initial: SubmissionPayload;
  rosterNames: string[];
  breaks: NamedRange[];
  finalsRanges: NamedRange[];
  shiftHours: string;
  finalsShiftHours: string;
};

export function PreferenceForm(p: Props) {
  const [marks, setMarks] = useState<Map<string, Kind>>(() => {
    const m = new Map<string, Kind>();
    for (const k of ['top', 'backup', 'blackout'] as const) for (const d of p.initial[k]) m.set(d, k);
    return m;
  });
  const [mode, setMode] = useState<Mode>('top');
  const [comment, setComment] = useState(p.initial.comment);
  const [result, setResult] = useState<SaveResult | null>(null);
  const [submitted, setSubmitted] = useState(!!p.submittedAt);
  const [dirty, setDirty] = useState(false);
  const [pending, startTransition] = useTransition();
  const nightByDate = useMemo(() => new Map(p.nights.map((n) => [n.date, n])), [p.nights]);
  const finalsNights = p.nights.filter((n) => n.finals);
  const doubleNights = p.nights.filter((n) => n.required > 1);
  const breakCount = p.breaks.filter((b) => b.start && b.end).length;

  const payload = (): SubmissionPayload => {
    const by = (k: Kind) => [...marks].filter(([, v]) => v === k).map(([d]) => d).sort();
    return { top: by('top'), backup: by('backup'), blackout: by('blackout'), comment };
  };
  const sub = payload();
  const check = checkSubmission(sub, p.nights, p.counts, { minGapDays: p.minGapDays, commentMaxLength: p.commentMaxLength });
  const wk = (xs: string[]) => xs.filter((d) => nightByDate.get(d)?.isWeekend).length;

  const tap = (d: string) => {
    if (!p.open) return;
    setMarks((prev) => {
      const next = new Map(prev);
      if (mode === 'clear' || next.get(d) === mode) next.delete(d);
      else next.set(d, mode);
      return next;
    });
    setDirty(true);
    setResult(null);
  };
  const save = (submit: boolean) =>
    startTransition(async () => {
      const res = await saveSubmissionAction(p.termId, payload(), submit);
      setResult(res);
      if (res.ok || !submit) setDirty(false);
      setSubmitted(res.submitted);
    });

  const counter = (label: string, n: number, target: string, good: boolean) => (
    <span className={`whitespace-nowrap rounded-lg px-2 py-1 ${good ? 'bg-green-50 text-green-900' : 'bg-white text-slate-800'}`}>
      {label} <b>{n}</b>/{target}
    </span>
  );

  return (
    <div className="mt-4 space-y-4">
      <div className={`${card} text-sm`}>
        {p.open ? (
          <p>
            Pick exactly <b>{p.counts.topPicks}</b> top picks and <b>{p.counts.backups}</b> backups (each with at least{' '}
            <b>{p.counts.weekendQuota}</b> weekend nights), and <b>{p.counts.blackoutMin}–{p.counts.blackoutMax}</b> blackout days. You&apos;ll work{' '}
            {p.counts.shiftsMin === p.counts.shiftsMax ? p.counts.shiftsMin : `${p.counts.shiftsMin}–${p.counts.shiftsMax}`} nights. Deadline:{' '}
            <LocalTime iso={p.deadline} fallback="none set" />.
          </p>
        ) : (
          <p>Submissions are closed. This is what you submitted.</p>
        )}
        <p className="mt-1 text-slate-600">Status: {submitted ? 'Submitted ✓' : 'Not submitted'}{dirty ? ' · unsaved changes' : ''}</p>
      </div>

      <div className="sticky top-14 z-10 -mx-4 space-y-2 bg-slate-50/95 px-4 py-2 backdrop-blur">
        {p.open && (
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Marking mode">
            {MODES.map((m) => (
              <button
                key={m.mode}
                type="button"
                role="radio"
                aria-checked={mode === m.mode}
                onClick={() => setMode(m.mode)}
                className={`min-h-11 rounded-xl text-sm font-semibold ${mode === m.mode ? `${m.cls} ring-4 ring-brand/30` : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1 text-xs" aria-live="polite">
          {counter('Top', sub.top.length, String(p.counts.topPicks), sub.top.length === p.counts.topPicks)}
          {counter('Backup', sub.backup.length, String(p.counts.backups), sub.backup.length === p.counts.backups)}
          {counter('Blackout', sub.blackout.length, `${p.counts.blackoutMin}–${p.counts.blackoutMax}`, sub.blackout.length >= p.counts.blackoutMin && sub.blackout.length <= p.counts.blackoutMax)}
          {counter('Weekend tops', wk(sub.top), String(p.counts.weekendQuota), wk(sub.top) >= p.counts.weekendQuota)}
          {counter('Weekend backups', wk(sub.backup), String(p.counts.weekendQuota), wk(sub.backup) >= p.counts.weekendQuota)}
        </div>
      </div>

      {(finalsNights.length > 0 || doubleNights.length > 0 || breakCount > 0) && (
        <div className="space-y-1 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          {finalsNights.length > 0 && (
            <p>
              <b>Finals week:</b> shifts on {rangeText(finalsNights)} run <b>{p.finalsShiftHours}</b> instead of the usual {p.shiftHours}. They are marked <span className="rounded bg-amber-500 px-1 text-[10px] font-bold text-white">F</span> on the calendar.
            </p>
          )}
          {doubleNights.length > 0 && (
            <p>
              <b>Two RAs on call</b> (marked <span className="rounded bg-purple-600 px-1 text-[10px] font-bold text-white">×2</span>): {doubleNights.map((n) => formatDate(n.date)).join(', ')}. Each of the two needs a slot.
            </p>
          )}
          {breakCount > 0 && (
            <p>
              <b>No shifts during breaks:</b> {p.breaks.map((b) => `${b.name || 'Break'} (${formatDate(b.start)} – ${formatDate(b.end)})`).join('; ')}. You don&apos;t need to mark those days.
            </p>
          )}
        </div>
      )}

      <div className={card}>
        <MonthCalendar
          start={p.start}
          end={p.end}
          initialDate={p.start}
          renderDay={(d, inRange) => {
            const n = nightByDate.get(d);
            if (!inRange || !n) {
              const br = inRange ? breakOn(p, d) : undefined;
              if (br) {
                return (
                  <div title={`${br.name}: no shift needed`} className="flex h-11 flex-col items-center justify-center rounded-lg bg-slate-100 text-sm leading-none text-slate-400">
                    <span>{dayOfMonth(d)}</span>
                    <span className="mt-0.5 text-[9px] uppercase tracking-wide">Break</span>
                  </div>
                );
              }
              return <div className="flex h-11 items-center justify-center rounded-lg text-sm text-slate-300">{dayOfMonth(d)}</div>;
            }
            const k = marks.get(d);
            return (
              <button
                type="button"
                onClick={() => tap(d)}
                disabled={!p.open}
                aria-label={`${d}${k ? ` ${k}` : ''}${n.isWeekend ? ' weekend' : ''}${n.finals ? ` finals week ${p.finalsShiftHours}` : ''}${n.required > 1 ? ` ${n.required} RAs` : ''}`}
                className={`relative flex h-11 w-full flex-col items-center justify-center rounded-lg text-sm leading-none ${k ? DAY_STYLE[k] : n.isWeekend ? 'bg-amber-100 text-slate-900' : 'bg-white text-slate-900 ring-1 ring-slate-200'}`}
              >
                <span>{dayOfMonth(d)}</span>
                {k && <span className="mt-0.5 text-[10px] font-bold no-underline">{LETTER[k]}</span>}
                {n.finals && <span className="absolute right-0.5 top-0.5 rounded bg-amber-500 px-1 text-[8px] font-bold leading-3 text-white no-underline">F</span>}
                {n.required > 1 && <span className="absolute left-0.5 top-0.5 rounded bg-purple-600 px-1 text-[8px] font-bold leading-3 text-white no-underline">×{n.required}</span>}
              </button>
            );
          }}
        />
        <p className="mt-3 text-xs text-slate-500">
          Shaded = weekend night. T = top pick (green), B = backup (blue), X = blackout (gray). F = finals-week shift ({p.finalsShiftHours}), ×2 = two RAs on call, gray &quot;Break&quot; = no shift needed. Tap a marked day again to clear it.
        </p>
      </div>

      <div className={card}>
        <label className="block text-sm font-medium text-slate-700" htmlFor="comment">
          Comment (optional)
        </label>
        <p className="text-xs text-slate-500">
          Examples: <i>I prefer Wednesdays</i>, <i>earlier in the semester is better</i>, <i>I&apos;d like my shifts right after Aaron&apos;s</i>,{' '}
          <i>avoid the week of Oct 12 if possible</i>.
          {p.rosterNames.length > 0 && <> RAs this term: {p.rosterNames.join(', ')}.</>}
        </p>
        <textarea
          id="comment"
          value={comment}
          onChange={(e) => (setComment(e.target.value), setDirty(true))}
          maxLength={p.commentMaxLength}
          disabled={!p.open}
          rows={3}
          className="mt-2 block w-full rounded-xl border border-slate-300 p-3 outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
        />
        <p className="text-right text-xs text-slate-500">
          {comment.length}/{p.commentMaxLength}
        </p>
      </div>

      {(check.errors.length > 0 || check.warnings.length > 0) && p.open && (
        <div className={`${card} text-sm`}>
          {check.errors.map((e) => (
            <p key={e} className="text-red-700">• {e}</p>
          ))}
          {check.warnings.map((w) => (
            <p key={w} className="text-amber-800">⚠ {w}</p>
          ))}
        </div>
      )}

      {result && (
        <div role="status" className={`rounded-xl p-3 text-sm ${result.ok ? 'bg-green-50 text-green-900' : 'bg-amber-50 text-amber-900'}`}>
          <p>{result.message}</p>
          {result.errors.map((e) => (
            <p key={e}>• {e}</p>
          ))}
        </div>
      )}

      {p.open && (
        <div className="sticky bottom-0 -mx-4 flex gap-2 bg-slate-50/95 px-4 py-3 backdrop-blur">
          <button type="button" className={`${btnSecondary} flex-1`} disabled={pending} onClick={() => save(false)}>
            Save draft
          </button>
          <button type="button" className={`${btnPrimary} flex-1`} disabled={pending || check.errors.length > 0} onClick={() => save(true)}>
            {pending ? 'Saving…' : submitted && !dirty ? 'Submitted ✓' : 'Submit'}
          </button>
        </div>
      )}
    </div>
  );
}


/** "Mon Dec 14 – Fri Dec 18" for consecutive nights, otherwise the dates joined. */
function rangeText(nights: Night[]): string {
  const dates = nights.map((n) => n.date);
  return dates.length > 1 ? `${formatDate(dates[0]!)} – ${formatDate(dates[dates.length - 1]!)}` : formatDate(dates[0]!);
}
