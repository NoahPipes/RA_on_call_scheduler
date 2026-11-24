import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { loadEngineMembers, loadOverrides, loadTerm } from '@/lib/term/load';
import { buildEngineInput, termSettingsOf } from '@/lib/term/settings';
import { GenerateRunner } from './GenerateRunner';

// Saving a run also has the AI score every shortlisted schedule's comments, which can take a minute or two.
export const maxDuration = 300;

export default async function GeneratePage({ params }: { params: Promise<{ termId: string }> }) {
  const { termId } = await params;
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) notFound();
  const [overrides, members] = await Promise.all([loadOverrides(db, termId), loadEngineMembers(db, termId)]);
  const input = buildEngineInput(term, overrides, members, 1);
  const { count: unsubmitted } = await db
    .from('term_members')
    .select('user_id', { count: 'exact', head: true })
    .eq('term_id', termId)
    .eq('is_participating', true)
    .is('submitted_at', null);
  const { count: commentCount } = await db.from('comments').select('user_id', { count: 'exact', head: true }).eq('term_id', termId).neq('text', '');
  return (
    <GenerateRunner
      termId={termId}
      baseInput={input}
      generator={termSettingsOf(term).generator}
      status={term.status}
      unsubmitted={unsubmitted ?? 0}
      commentCount={commentCount ?? 0}
      aiScoring={!!process.env.ANTHROPIC_API_KEY}
    />
  );
}
