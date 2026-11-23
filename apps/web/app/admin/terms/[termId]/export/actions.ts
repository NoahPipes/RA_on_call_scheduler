'use server';

import { requireAdmin } from '@/lib/auth/current';
import { appUrl, formatDeadline, sendEmails, type Email } from '@/lib/email';
import { templates } from '@/lib/email-templates';
import { describeShift } from '@/lib/schedule/notes';
import { termSettingsOf } from '@/lib/term/settings';
import { loadScheduleForView, nightsFor } from '@/lib/schedule/published';
import { createClient } from '@/lib/supabase/server';
import { loadMembers, loadTerm } from '@/lib/term/load';

export type EmailKind = 'invite' | 'reminder' | 'published';

export async function sendTermEmailsAction(termId: string, kind: EmailKind): Promise<{ message: string }> {
  await requireAdmin();
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) return { message: 'Term not found.' };
  if (term.is_sandbox) return { message: 'Sandbox terms never send email.' };
  const members = (await loadMembers(db, termId)).filter((m) => m.active && m.participating && !m.isFake);
  const deadline = formatDeadline(term.submission_deadline);
  let emails: Email[] = [];
  if (kind === 'invite') {
    emails = members.map((m) => ({ to: m.email, ...templates.invite({ firstName: m.firstName, term: term.name, deadline, url: `${appUrl()}/terms/${termId}/preferences` }) }));
  } else if (kind === 'reminder') {
    emails = members.filter((m) => !m.submittedAt).map((m) => ({ to: m.email, ...templates.reminder({ firstName: m.firstName, term: term.name, deadline, url: `${appUrl()}/terms/${termId}/preferences` }) }));
  } else {
    const view = await loadScheduleForView(db, termId);
    if (!view?.schedule) return { message: 'Publish a schedule first.' };
    const hours = termSettingsOf(term);
    const nightByDate = new Map(view.nights.map((n) => [n.date, n]));
    emails = members.map((m) => ({
      to: m.email,
      ...templates.published({
        firstName: m.firstName,
        term: term.name,
        nights: nightsFor(view.schedule!.assignments, m.id).map((d) =>
          describeShift(
            nightByDate.get(d),
            d,
            hours,
            (view.schedule!.assignments[d] ?? []).filter((id) => id !== m.id).map((id) => (view.names[id] ?? '').split(' ')[0] ?? '').filter(Boolean),
          ),
        ),
        url: `${appUrl()}/terms/${termId}/schedule`,
      }),
    }));
  }
  if (emails.length === 0) return { message: 'Nobody to email.' };
  try {
    const r = await sendEmails(emails);
    return { message: `Sent ${r.sent} email(s).${r.failed.length ? ` Failed: ${r.failed.join('; ')}` : ''}` };
  } catch (e) {
    return { message: e instanceof Error ? e.message : 'Sending failed.' };
  }
}
