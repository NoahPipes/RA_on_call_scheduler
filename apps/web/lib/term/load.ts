import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Rule } from '@ra/engine';
import type { Database } from '@/lib/database.types';
import type { MemberData, OverrideRow, TermRow } from './settings';

type Db = SupabaseClient<Database>;

export const TERM_COLUMNS = 'id, name, start_date, end_date, submission_deadline, status, settings, is_sandbox';

export async function loadTerm(db: Db, termId: string): Promise<TermRow | null> {
  const { data } = await db.from('terms').select(TERM_COLUMNS).eq('id', termId).maybeSingle();
  return (data as TermRow | null) ?? null;
}

export async function loadOverrides(db: Db, termId: string): Promise<OverrideRow[]> {
  const { data } = await db
    .from('night_overrides')
    .select('date, required_count, is_weekend, locked_user_ids, forbidden_user_ids')
    .eq('term_id', termId);
  return data ?? [];
}

export type MemberRow = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  active: boolean;
  isFake: boolean;
  participating: boolean;
  submittedAt: string | null;
};

/** All members of a term with their user info (admin client or admin session). */
export async function loadMembers(db: Db, termId: string): Promise<MemberRow[]> {
  const { data } = await db
    .from('term_members')
    .select('user_id, is_participating, submitted_at, users!inner(first_name, last_name, email, active, is_fake)')
    .eq('term_id', termId);
  return (data ?? [])
    .map((m) => ({
      id: m.user_id,
      firstName: m.users.first_name,
      lastName: m.users.last_name,
      email: m.users.email,
      active: m.users.active,
      isFake: m.users.is_fake,
      participating: m.is_participating,
      submittedAt: m.submitted_at,
    }))
    .sort((a, b) => a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName));
}

/** Active participating members with their preferences and *approved* comment rules. */
export async function loadEngineMembers(db: Db, termId: string): Promise<MemberData[]> {
  const members = (await loadMembers(db, termId)).filter((m) => m.active && m.participating);
  const { data: prefs } = await db.from('preferences').select('user_id, date, kind').eq('term_id', termId);
  const { data: comments } = await db.from('comments').select('user_id, parsed_rules, approved').eq('term_id', termId);
  return members.map((m) => {
    const mine = (prefs ?? []).filter((p) => p.user_id === m.id);
    const c = (comments ?? []).find((x) => x.user_id === m.id);
    const rules = c?.approved && Array.isArray(c.parsed_rules) ? (c.parsed_rules as unknown as Rule[]) : [];
    return {
      id: m.id,
      name: m.firstName,
      top: mine.filter((p) => p.kind === 'top').map((p) => p.date),
      backup: mine.filter((p) => p.kind === 'backup').map((p) => p.date),
      blackout: mine.filter((p) => p.kind === 'blackout').map((p) => p.date),
      rules,
    };
  });
}

export function participatingCount(members: MemberRow[]): number {
  return members.filter((m) => m.active && m.participating).length;
}
