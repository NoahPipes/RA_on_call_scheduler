'use server';

import { requireAdmin } from '@/lib/auth/current';
import { createAccessCode } from '@/lib/auth/access-code';
import { accessPepper } from '@/lib/auth/pepper';
import { appUrl } from '@/lib/email';
import { createAdminClient } from '@/lib/supabase/admin';

export type IssuedCode = { userId: string; name: string; email: string; code: string; link: string };
export type IssueResult = { error?: string; items?: IssuedCode[]; expiresAt?: string };

async function issue(userIds: string[]): Promise<IssueResult> {
  const me = await requireAdmin(); // re-check on every call
  const admin = createAdminClient();
  const { data: users } = await admin.from('users').select('id, email, first_name, last_name, active, is_fake').in('id', userIds);
  const items: IssuedCode[] = [];
  let expiresAt = '';
  for (const u of (users ?? []).filter((x) => x.active && !x.is_fake).sort((a, b) => a.first_name.localeCompare(b.first_name))) {
    const made = await createAccessCode({ admin, pepper: accessPepper() }, u.id, me.id);
    expiresAt = made.expiresAt;
    items.push({ userId: u.id, name: `${u.first_name} ${u.last_name}`.trim(), email: u.email, code: made.formatted, link: `${appUrl()}/access?c=${made.code}` });
  }
  if (items.length === 0) return { error: 'No active people to make codes for.' };
  return { items, expiresAt };
}

/** A new one-time code for one person (their older unused codes stop working). */
export async function createAccessCodeAction(userId: string): Promise<IssueResult> {
  return issue([userId]);
}

/** New codes for everyone active on the roster. Shown once; print or copy them now. */
export async function createAllAccessCodesAction(): Promise<IssueResult> {
  await requireAdmin();
  const { data } = await createAdminClient().from('users').select('id').eq('active', true).eq('is_fake', false);
  return issue((data ?? []).map((u) => u.id));
}
