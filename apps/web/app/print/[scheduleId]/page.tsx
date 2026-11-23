import { WEEKDAY_NAMES, weekdayOf } from '@ra/engine';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth/current';
import { loadScheduleForView, nightsFor } from '@/lib/schedule/published';
import { createClient } from '@/lib/supabase/server';
import { nightNote } from '@/lib/schedule/notes';
import { termSettingsOf } from '@/lib/term/settings';
import { PrintButton } from './PrintButton';

export default async function PrintPage({ params }: { params: Promise<{ scheduleId: string }> }) {
  await requireUser();
  const { scheduleId } = await params;
  const db = await createClient();
  const { data: row } = await db.from('schedules').select('term_id').eq('id', scheduleId).maybeSingle();
  if (!row) notFound();
  const view = await loadScheduleForView(db, row.term_id, scheduleId);
  if (!view?.schedule) notFound();
  const { term, schedule, nights, names } = view;
  const people = Object.entries(names).sort((a, b) => a[1].localeCompare(b[1]));
  const hours = termSettingsOf(term);
  return (
    <main className="mx-auto max-w-3xl bg-white p-6 text-sm print:p-0">
      <div className="flex items-center justify-between print:hidden">
        <p className="text-slate-500">Use your browser&apos;s print dialog to print or “Save as PDF”.</p>
        <PrintButton />
      </div>
      <h1 className="mt-4 text-xl font-bold">{term.name}: RA on-call schedule</h1>
      <p className="text-slate-600">
        {term.start_date} to {term.end_date} · usual shift {hours.shiftHours}
        {!schedule.is_published && ' · DRAFT (not published)'}
      </p>
      <table className="mt-4 w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-slate-800 text-left"><th className="py-1">Date</th><th>Night</th><th>On call</th><th>Notes</th></tr>
        </thead>
        <tbody>
          {nights.map((n) => (
            <tr key={n.date} className={`border-b border-slate-200 ${n.isWeekend ? 'bg-slate-50 print:bg-slate-100' : ''}`} style={{ breakInside: 'avoid' }}>
              <td className="py-1 font-mono">{n.date}</td>
              <td>{WEEKDAY_NAMES[weekdayOf(n.date)]}</td>
              <td>{(schedule.assignments[n.date] ?? []).map((id) => names[id] ?? '?').join(', ')}</td>
              <td className="text-xs">{nightNote(n, hours) ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2 className="mt-6 text-lg font-semibold" style={{ breakBefore: 'page' }}>Nights per RA</h2>
      <table className="mt-2 w-full border-collapse">
        <tbody>
          {people.map(([id, name]) => {
            const mine = nightsFor(schedule.assignments, id);
            return (
              <tr key={id} className="border-b border-slate-200 align-top">
                <td className="w-40 py-1 font-medium">{name}</td>
                <td className="py-1">{mine.map((d) => d.slice(5)).join(', ')} ({mine.length})</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </main>
  );
}
