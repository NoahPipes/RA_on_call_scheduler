import { pickCounts } from '@ra/engine';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { requireUser } from '@/lib/auth/current';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { loadMembers, loadOverrides, loadTerm, participatingCount } from '@/lib/term/load';
import { nightsOf, submissionsOpen, termSettingsOf } from '@/lib/term/settings';
import { PreferenceForm } from './PreferenceForm';

export default async function PreferencesPage({ params }: { params: Promise<{ termId: string }> }) {
  const user = await requireUser();
  const { termId } = await params;
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) notFound();
  const { data: membership } = await db.from('term_members').select('is_participating, submitted_at').eq('term_id', termId).eq('user_id', user.id).maybeSingle();
  if (!membership) notFound();
  const settings = termSettingsOf(term);
  const nights = nightsOf(term, await loadOverrides(db, termId));
  const counts = pickCounts(settings, nights, participatingCount(await loadMembers(createAdminClient(), termId)));
  const [{ data: prefs }, { data: comment }, { data: names }] = await Promise.all([
    db.from('preferences').select('date, kind').eq('term_id', termId).eq('user_id', user.id),
    db.from('comments').select('text').eq('term_id', termId).eq('user_id', user.id).maybeSingle(),
    db.rpc('term_roster', { t: termId }),
  ]);
  const open = submissionsOpen(term) && membership.is_participating;

  return (
    <AppShell user={user}>
      <Link href="/" className="text-sm text-slate-500 hover:underline">← Home</Link>
      <h1 className="mt-1 text-2xl font-semibold">{term.name}: my preferences</h1>
      {!membership.is_participating && <p className="mt-2 rounded-xl bg-slate-100 p-3 text-sm">You&apos;re not on the schedule for this term.</p>}
      <PreferenceForm
        termId={termId}
        start={term.start_date}
        end={term.end_date}
        nights={nights}
        counts={counts}
        minGapDays={settings.minGapDays}
        commentMaxLength={settings.commentMaxLength}
        deadline={term.submission_deadline}
        open={open}
        submittedAt={membership.submitted_at}
        initial={{
          top: (prefs ?? []).filter((p) => p.kind === 'top').map((p) => p.date),
          backup: (prefs ?? []).filter((p) => p.kind === 'backup').map((p) => p.date),
          blackout: (prefs ?? []).filter((p) => p.kind === 'blackout').map((p) => p.date),
          comment: comment?.text ?? '',
        }}
        rosterNames={(names ?? []).filter((n) => n.id !== user.id).map((n) => n.first_name)}
        breaks={settings.breaks}
        finalsRanges={settings.finalsRanges}
        shiftHours={settings.shiftHours}
        finalsShiftHours={settings.finalsShiftHours}
      />
    </AppShell>
  );
}
