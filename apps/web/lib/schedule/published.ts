import 'server-only';
import type { Assignments } from '@ra/engine';
import type { createClient } from '@/lib/supabase/server';
import { loadOverrides, loadTerm } from '@/lib/term/load';
import { nightsOf } from '@/lib/term/settings';

type Db = Awaited<ReturnType<typeof createClient>>;

/** A schedule (the published one by default) with its nights and names, as the current user may see it. */
export async function loadScheduleForView(db: Db, termId: string, scheduleId?: string) {
  const term = await loadTerm(db, termId);
  if (!term) return null;
  let q = db.from('schedules').select('id, rank, assignments, is_published').eq('term_id', termId);
  q = scheduleId ? q.eq('id', scheduleId) : q.eq('is_published', true);
  const { data: s } = await q.maybeSingle();
  if (!s) return { term, schedule: null, nights: [], names: {} as Record<string, string> };
  const [overrides, { data: roster }] = await Promise.all([loadOverrides(db, termId), db.rpc('term_roster', { t: termId })]);
  const names = Object.fromEntries((roster ?? []).map((r) => [r.id, `${r.first_name} ${r.last_name}`.trim()]));
  const assignments = s.assignments as Assignments;
  // Use the term's nights, plus any date in the schedule (in case settings changed after publishing).
  const nights = nightsOf(term, overrides);
  return { term, schedule: { ...s, assignments }, nights, names };
}

export function nightsFor(assignments: Assignments, userId: string): string[] {
  return Object.entries(assignments)
    .filter(([, ids]) => ids.includes(userId))
    .map(([d]) => d)
    .sort();
}
