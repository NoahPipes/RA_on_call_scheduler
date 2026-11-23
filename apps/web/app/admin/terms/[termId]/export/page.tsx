import Link from 'next/link';
import { notFound } from 'next/navigation';
import { card } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { emailConfigured } from '@/lib/email';
import { createClient } from '@/lib/supabase/server';
import { loadMembers, loadTerm } from '@/lib/term/load';
import { EmailButtons } from './EmailButtons';

export default async function ExportPage({ params }: { params: Promise<{ termId: string }> }) {
  const { termId } = await params;
  const admin = await requireAdmin();
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) notFound();
  const { data: pub } = await db.from('schedules').select('id, rank').eq('term_id', termId).eq('is_published', true).maybeSingle();
  const members = (await loadMembers(db, termId)).filter((m) => m.active && m.participating);
  const link = 'inline-flex min-h-11 items-center rounded-lg px-3 text-brand underline';
  return (
    <div className="space-y-6">
      <section className={card}>
        <h2 className="font-semibold">Export the published schedule</h2>
        {!pub ? (
          <p className="mt-2 text-sm text-slate-600">Publish a schedule first (Results → open one → Publish). Draft schedules also have a Print view.</p>
        ) : (
          <>
            <div className="mt-2 flex flex-wrap gap-2">
              <a className={link} href={`/admin/terms/${termId}/export/csv?schedule=${pub.id}`}>Download full schedule (.csv)</a>
              <a className={link} href={`/admin/terms/${termId}/export/ics?schedule=${pub.id}`}>Download full schedule (.ics)</a>
              <Link className={link} href={`/print/${pub.id}`} target="_blank">Printable view / PDF</Link>
            </div>
            <h3 className="mt-4 text-sm font-medium text-slate-600">Outlook meeting invitations (.ics)</h3>
            <p className="mt-1 text-sm text-slate-600">
              One event per RA per shift, with you as organizer and the RA as attendee. Import it into Outlook Desktop (a separate review calendar is safest), check a few events,
              then send the invitations or updates. RAs whose address is a placeholder (@sim.invalid) are left out so nothing bounces.
            </p>
            <form method="get" action={`/admin/terms/${termId}/export/invites`} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="schedule" value={pub.id} />
              <label className="text-sm">
                <span className="block text-slate-600">Organizer email</span>
                <input name="organizer" type="email" defaultValue={admin.email} required className="min-h-11 rounded-lg border border-slate-300 px-3" />
              </label>
              <label className="text-sm">
                <span className="block text-slate-600">Event title</span>
                <input name="title" defaultValue="RA on call" maxLength={60} className="min-h-11 rounded-lg border border-slate-300 px-3" />
              </label>
              <button className="min-h-11 rounded-lg bg-gold px-4 font-semibold text-black" type="submit">Download invitations (.ics)</button>
            </form>
            <h3 className="mt-4 text-sm font-medium text-slate-600">Calendar file (.ics) for one RA</h3>
            <ul className="mt-1 grid gap-1 md:grid-cols-3">
              {members.map((m) => (
                <li key={m.id}>
                  <a className={link} href={`/terms/${termId}/schedule/ics?ra=${m.id}&schedule=${pub.id}`}>{m.firstName} {m.lastName}</a>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section className={card}>
        <h2 className="font-semibold">Emails</h2>
        {term.is_sandbox ? (
          <p className="mt-2 text-sm text-slate-600">This is a sandbox term with fake RAs; it never sends email.</p>
        ) : !emailConfigured() ? (
          <p className="mt-2 text-sm text-amber-800">Email isn&apos;t set up on the server yet (SMTP settings). See docs/DEPLOY.md, step “App emails”.</p>
        ) : (
          <EmailButtons termId={termId} published={!!pub} unsubmitted={members.filter((m) => !m.submittedAt).length} total={members.length} />
        )}
      </section>
    </div>
  );
}
