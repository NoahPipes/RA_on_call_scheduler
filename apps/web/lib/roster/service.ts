/**
 * Roster ↔ login link (spec section 8): adding an RA creates their Supabase
 * Auth user; deactivating bans that user (no new codes, no token refresh) and
 * Row Level Security stops their data access immediately.
 * Call only after checking the caller is an admin.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import type { RosterEntry } from './parse';

type Db = SupabaseClient<Database>;

/** ~100 years: Supabase's way of saying "banned until unbanned". */
const BAN_FOREVER = '876000h';

export type AddResult = { added: string[]; skipped: string[]; failed: string[] };

export async function addToRoster(admin: Db, entries: RosterEntry[]): Promise<AddResult> {
  const out: AddResult = { added: [], skipped: [], failed: [] };
  for (const e of entries) {
    const { data: existing } = await admin.from('users').select('id').eq('email', e.email).maybeSingle();
    if (existing) {
      out.skipped.push(`${e.email} is already on the roster`);
      continue;
    }
    const { data: created, error } = await admin.auth.admin.createUser({ email: e.email, email_confirm: true });
    let authId = created?.user?.id;
    let adopted = false;
    if (error?.code === 'email_exists' || /already (been )?registered/i.test(error?.message ?? '')) {
      // A login already exists (e.g. made by hand in the Supabase dashboard): reuse it.
      authId = await findAuthUserId(admin, e.email);
      adopted = !!authId;
    }
    if (!authId) {
      out.failed.push(`${e.email}: ${error?.message ?? 'could not create login'}`);
      continue;
    }
    const { error: insertError } = await admin.from('users').insert({
      id: authId,
      email: e.email,
      first_name: e.firstName || e.email.split('@')[0]!,
      last_name: e.lastName,
      role: 'ra',
    });
    if (insertError) {
      if (!adopted) await admin.auth.admin.deleteUser(authId);
      out.failed.push(`${e.email}: ${insertError.message}`);
      continue;
    }
    out.added.push(e.email);
  }
  return out;
}

async function findAuthUserId(admin: Db, email: string): Promise<string | undefined> {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return undefined;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return undefined;
  }
  return undefined;
}

export async function setActive(admin: Db, userId: string, active: boolean): Promise<void> {
  if (!active) await assertNotLastAdmin(admin, userId, 'deactivate');
  const { error } = await admin.from('users').update({ active }).eq('id', userId);
  if (error) throw new Error(error.message);
  const { error: banError } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : BAN_FOREVER });
  if (banError) throw new Error(banError.message);
}

export async function setRole(admin: Db, userId: string, role: 'admin' | 'ra'): Promise<void> {
  if (role === 'ra') await assertNotLastAdmin(admin, userId, 'demote');
  const { error } = await admin.from('users').update({ role }).eq('id', userId);
  if (error) throw new Error(error.message);
}

/** Deletes the person and (via cascade) all their submissions. */
export async function removeFromRoster(admin: Db, userId: string): Promise<void> {
  await assertNotLastAdmin(admin, userId, 'delete');
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw new Error(error.message);
}

async function assertNotLastAdmin(admin: Db, userId: string, verb: string): Promise<void> {
  const { data } = await admin.from('users').select('id').eq('role', 'admin').eq('active', true);
  const admins = (data ?? []).map((r) => r.id);
  if (admins.length === 1 && admins[0] === userId) {
    throw new Error(`You can't ${verb} the only active admin. Promote someone else first.`);
  }
}

export async function updateName(admin: Db, userId: string, firstName: string, lastName: string): Promise<void> {
  if (!firstName.trim()) throw new Error('First name is required.');
  const { error } = await admin.from('users').update({ first_name: firstName.trim(), last_name: lastName.trim() }).eq('id', userId);
  if (error) throw new Error(error.message);
}
