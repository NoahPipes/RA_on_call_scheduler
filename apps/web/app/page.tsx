import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { LocalTime } from '@/components/LocalTime';
import { card } from '@/components/ui';
import { requireUser } from '@/lib/auth/current';
import { createClient } from '@/lib/supabase/server';

export default async function Home() {
  const user = await requireUser();
  const db = await createClient();
  const { data: memberships } = await db
    .from('term_members')
    .select('term_id, is_participating, submitted_at, terms!inner(id, name, status, start_date, end_date, submission_deadline)')
    .eq('user_id', user.id)
    .neq('terms.status', 'draft');
  const terms = (memberships ?? []).sort((a, b) => b.terms.start_date.localeCompare(a.terms.start_date));

  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold">Hi, {user.firstName}</h1>
      <p className="mt-1 text-slate-600">
        Signed in as {user.email} · {user.role === 'admin' ? 'Admin' : 'RA'}
      </p>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {terms.map((m) => (
          <section key={m.term_id} className={card}>
            <h2 className="font-semibold">{m.terms.name}</h2>
            <p className="text-sm text-slate-600">
              {m.terms.start_date} → {m.terms.end_date}
            </p>
            {m.terms.status === 'published' ? (
              <Link href={`/terms/${m.term_id}/schedule`} className="mt-3 inline-block font-medium text-brand hover:underline">
                See the schedule and my nights →
              </Link>
            ) : (
              <>
                <p className="mt-2 text-sm">
                  {m.submitted_at ? 'Preferences submitted ✓' : 'Preferences not submitted yet'} · deadline <LocalTime iso={m.terms.submission_deadline} fallback="none" />
                </p>
                <Link href={`/terms/${m.term_id}/preferences`} className="mt-3 inline-block font-medium text-brand hover:underline">
                  {m.terms.status === 'collecting' ? (m.submitted_at ? 'Edit my preferences →' : 'Enter my preferences →') : 'View my preferences →'}
                </Link>
              </>
            )}
          </section>
        ))}
        {terms.length === 0 && (
          <section className={card}>
            <p className="text-slate-600">Nothing to do yet. You&apos;ll get an email when your hall opens preferences.</p>
          </section>
        )}
        {user.role === 'admin' && (
          <Link href="/admin/terms" className={`${card} block hover:ring-2 hover:ring-brand`}>
            <h2 className="font-semibold">Admin: terms →</h2>
            <p className="mt-1 text-sm text-slate-600">Create terms, settings, submissions, comments, generate and publish.</p>
          </Link>
        )}
        {user.role === 'admin' && (
          <a href="/admin/simulator" className={`${card} block hover:ring-2 hover:ring-brand`}>
            <h2 className="font-semibold">Simulator →</h2>
            <p className="mt-1 text-sm text-slate-600">Try the scheduler with fake RAs.</p>
          </a>
        )}
      </div>
    </AppShell>
  );
}
