import { notFound } from 'next/navigation';
import { LocalTime } from '@/components/LocalTime';
import { card } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';
import { loadMembers, loadOverrides, loadTerm } from '@/lib/term/load';
import { nightsOf } from '@/lib/term/settings';
import { Heatmap } from './Heatmap';

export default async function SubmissionsPage({ params }: { params: Promise<{ termId: string }> }) {
  const { termId } = await params;
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) notFound();
  const [members, overrides, { data: prefs }] = await Promise.all([
    loadMembers(db, termId),
    loadOverrides(db, termId),
    db.from('preferences').select('user_id, date, kind').eq('term_id', termId),
  ]);
  const scheduled = members.filter((m) => m.active && m.participating);
  const counted = new Set(scheduled.map((m) => m.id));
  const counts: Record<string, { top: number; backup: number; blackout: number }> = {};
  for (const p of prefs ?? []) {
    if (!counted.has(p.user_id)) continue;
    counts[p.date] ??= { top: 0, backup: 0, blackout: 0 };
    counts[p.date]![p.kind]++;
  }
  const done = scheduled.filter((m) => m.submittedAt);
  const missing = scheduled.filter((m) => !m.submittedAt);
  return (
    <div className="space-y-6">
      <section className={card}>
        <h2 className="font-semibold">
          {done.length} of {scheduled.length} submitted
        </h2>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <div>
            <h3 className="text-sm font-medium text-slate-600">Not submitted</h3>
            <ul className="mt-1 text-sm">{missing.map((m) => <li key={m.id}>{m.firstName} {m.lastName}</li>)}</ul>
            {missing.length === 0 && <p className="text-sm text-green-800">Everyone is in.</p>}
          </div>
          <div>
            <h3 className="text-sm font-medium text-slate-600">Submitted</h3>
            <ul className="mt-1 text-sm">
              {done.map((m) => (
                <li key={m.id}>
                  {m.firstName} {m.lastName} · <LocalTime iso={m.submittedAt} />
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500">Reminder emails: Export tab → Emails.</p>
      </section>
      <Heatmap start={term.start_date} end={term.end_date} nights={nightsOf(term, overrides)} counts={counts} raCount={scheduled.length} />
    </div>
  );
}
