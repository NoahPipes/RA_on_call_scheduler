import type { Rule } from '@ra/engine';
import { notFound } from 'next/navigation';
import { card } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';
import { loadMembers, loadTerm } from '@/lib/term/load';
import { CommentsEditor } from './CommentsEditor';

export default async function CommentsPage({ params }: { params: Promise<{ termId: string }> }) {
  const { termId } = await params;
  const db = await createClient();
  const term = await loadTerm(db, termId);
  if (!term) notFound();
  const members = await loadMembers(db, termId);
  const { data: comments } = await db.from('comments').select('user_id, text, parsed_rules, parse_issues, approved, parsed_at').eq('term_id', termId);
  const people = members.map((m) => ({ id: m.id, name: `${m.firstName} ${m.lastName}`.trim() }));
  const items = (comments ?? [])
    .filter((c) => c.text.trim())
    .map((c) => ({
      userId: c.user_id,
      name: people.find((p) => p.id === c.user_id)?.name ?? 'Unknown',
      text: c.text,
      rules: (Array.isArray(c.parsed_rules) ? c.parsed_rules : []) as unknown as Rule[],
      issues: (Array.isArray(c.parse_issues) ? c.parse_issues : []) as string[],
      approved: c.approved,
      parsed: !!c.parsed_at,
    }))
    .sort((a, b) => Number(a.approved) - Number(b.approved) || a.name.localeCompare(b.name));
  const aiEnabled = !!process.env.ANTHROPIC_API_KEY;
  return (
    <div className="space-y-4">
      <div className={card}>
        <p className="text-sm text-slate-600">
          Each comment beside its rules. Only <b>approved</b> rules count when ranking schedules. Strength: weak 1 / medium 2 / strong 3.{' '}
          {aiEnabled ? 'Rules were suggested by AI when the RA submitted; check them before approving.' : 'No AI key is set, so add rules with the dropdowns.'}
        </p>
      </div>
      {items.length === 0 && <p className="text-slate-600">No comments yet.</p>}
      <CommentsEditor termId={termId} items={items} people={people} start={term.start_date} end={term.end_date} aiEnabled={aiEnabled} />
    </div>
  );
}
