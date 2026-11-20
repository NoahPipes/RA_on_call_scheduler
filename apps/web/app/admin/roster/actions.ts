'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth/current';
import { parseRosterText } from '@/lib/roster/parse';
import { addToRoster, removeFromRoster, setActive, setRole } from '@/lib/roster/service';
import { createAdminClient } from '@/lib/supabase/admin';

export type AddState = { added: string[]; skipped: string[]; errors: string[] } | null;

export async function addRasAction(_prev: AddState, form: FormData): Promise<AddState> {
  await requireAdmin(); // every action re-checks: never trust the page that called it
  const { entries, errors } = parseRosterText(String(form.get('list') ?? ''));
  if (entries.length === 0) return { added: [], skipped: [], errors: errors.length ? errors : ['Paste at least one email.'] };
  const res = await addToRoster(createAdminClient(), entries);
  revalidatePath('/admin/roster');
  return { added: res.added, skipped: res.skipped, errors: [...errors, ...res.failed] };
}

export type RowState = { error?: string } | null;

export async function rosterRowAction(_prev: RowState, form: FormData): Promise<RowState> {
  const me = await requireAdmin();
  const userId = String(form.get('userId') ?? '');
  const op = String(form.get('op') ?? '');
  const admin = createAdminClient();
  try {
    if (op === 'deactivate' || op === 'delete' || op === 'demote') {
      if (userId === me.id && op !== 'demote') return { error: "You can't do that to your own account." };
    }
    if (op === 'activate') await setActive(admin, userId, true);
    else if (op === 'deactivate') await setActive(admin, userId, false);
    else if (op === 'promote') await setRole(admin, userId, 'admin');
    else if (op === 'demote') await setRole(admin, userId, 'ra');
    else if (op === 'delete') await removeFromRoster(admin, userId);
    else return { error: 'Unknown action.' };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Something went wrong.' };
  }
  revalidatePath('/admin/roster');
  return null;
}
