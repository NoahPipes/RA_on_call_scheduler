import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { loadMembers, loadOverrides, loadTerm } from '@/lib/term/load';
import { nightsOf, termSettingsOf } from '@/lib/term/settings';
import { NightEditor } from './NightEditor';
import { DeleteTerm } from './DeleteTerm';
import { SettingsForm } from './SettingsForm';

export default async function SettingsPage({ params }: { params: Promise<{ termId: string }> }) {
  const { termId } = await params;
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) notFound();
  const [overrides, members] = await Promise.all([loadOverrides(db, termId), loadMembers(db, termId)]);
  const settings = termSettingsOf(term);
  const people = members.filter((m) => m.active).map((m) => ({ id: m.id, name: `${m.firstName} ${m.lastName}`.trim() }));
  return (
    <div className="space-y-6">
      <SettingsForm term={term} settings={settings} people={people} />
      <NightEditor
        termId={termId}
        start={term.start_date}
        end={term.end_date}
        nights={nightsOf(term, overrides)}
        overrides={overrides}
        defaultRequired={settings.defaultRequired}
        weekendWeekdays={settings.weekendWeekdays}
        people={people}
      />
      <DeleteTerm termId={termId} name={term.name} sandbox={term.is_sandbox} />
    </div>
  );
}
