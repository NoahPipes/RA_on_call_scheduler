import 'server-only';
import type { Assignments } from '@ra/engine';
import type { createClient } from '@/lib/supabase/server';

type Db = Awaited<ReturnType<typeof createClient>>;

/**
 * Email addresses for everyone on a schedule (admin exports only; the member-facing
 * roster function deliberately returns names only). Anyone without a stored address
 * gets a made-up one on the unreachable @sim.invalid domain, so no cell is ever blank.
 */
export async function loadEmails(db: Db, assignments: Assignments, nameOf: (id: string) => string): Promise<(id: string) => string> {
  const ids = [...new Set(Object.values(assignments).flat())];
  const { data } = ids.length ? await db.from('users').select('id, email').in('id', ids) : { data: [] };
  const byId = new Map((data ?? []).map((u) => [u.id, (u.email ?? '').trim()]));
  return (id) => {
    const real = byId.get(id);
    if (real) return real;
    const slug = nameOf(id).toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || 'ra';
    return `${slug}@sim.invalid`;
  };
}
