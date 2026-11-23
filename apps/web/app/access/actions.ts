'use server';

import { redirect } from 'next/navigation';
import { checkAccessCode, signInWithChecked } from '@/lib/auth/access-code';
import { accessPepper } from '@/lib/auth/pepper';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export type AccessLinkState = { error?: string };

/** The "Sign in" button on the access-link page (a button, not the link itself, so link previews can't use the code up). */
export async function accessLinkAction(_prev: AccessLinkState, form: FormData): Promise<AccessLinkState> {
  const deps = { admin: createAdminClient(), auth: await createClient(), pepper: accessPepper() };
  const checked = await checkAccessCode(deps, String(form.get('code') ?? ''));
  if (!checked.ok) return { error: checked.message };
  const result = await signInWithChecked(deps, checked);
  if (!result.ok) return { error: result.message };
  redirect('/');
}
