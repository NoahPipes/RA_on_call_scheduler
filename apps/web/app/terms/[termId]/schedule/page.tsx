import { WEEKDAY_NAMES, formatDate, weekdayOf } from '@ra/engine';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { card } from '@/components/ui';
import { requireUser } from '@/lib/auth/current';
import { loadScheduleForView, nightsFor } from '@/lib/schedule/published';
import { createClient } from '@/lib/supabase/server';
import { FullSchedule } from './FullSchedule';

const KIND = { top: ['Top pick', 'bg-green-100 text-green-900'], backup: ['Backup', 'bg-blue-100 text-blue-900'], neutral: ['Neutral', 'bg-slate-100 text-slate-700'] } as const;

export default async function MySchedulePage({ params }: { params: Promise<{ termId: string }> }) {
  const user = await requireUser();
  const { termId } = await params;
  const db = await createClient();
  const view = await loadScheduleForView(db, termId);
  if (!view) notFound();
  const { term, schedule, nights, names } = view;
  const { data: prefs } = await db.from('preferences').select('date, kind').eq('term_id', termId).eq('user_id', user.id);
  const kindOf = (d: string) => (prefs?.find((p) => p.date === d)?.kind as 'top' | 'backup' | undefined) ?? 'neutral';
  const mine = schedule ? nightsFor(schedule.assignments, user.id) : [];
  return (
    <AppShell user={user}>
      <Link href="/" className="text-sm text-slate-500 hover:underline">← Home</Link>
      <h1 className="mt-1 text-2xl font-semibold">{term.name}: on-call schedule</h1>
      {!schedule ? (
        <p className="mt-4 text-slate-600">The schedule hasn&apos;t been published yet.</p>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_2fr]">
          <section className={card}>
            <h2 className="font-semibold">My nights ({mine.length})</h2>
            <ul className="mt-2 divide-y divide-slate-100">
              {mine.map((d) => {
                const k = KIND[kindOf(d) as keyof typeof KIND] ?? KIND.neutral;
                return (
                  <li key={d} className="flex items-center justify-between py-2">
                    <span>
                      {formatDate(d)} <span className="text-xs text-slate-500">{WEEKDAY_NAMES[weekdayOf(d)]} night</span>
                    </span>
                    <span className={`rounded px-2 py-0.5 text-xs ${k[1]}`}>{k[0]}</span>
                  </li>
                );
              })}
            </ul>
            <a href={`/terms/${termId}/schedule/ics`} className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-brand px-4 font-semibold text-white">
              Add to calendar (.ics)
            </a>
          </section>
          <FullSchedule nights={nights} assignments={schedule.assignments} names={names} me={user.id} start={term.start_date} end={term.end_date} />
        </div>
      )}
    </AppShell>
  );
}
