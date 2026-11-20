'use server';

import { redirect } from 'next/navigation';
import { GENERIC_CODE_MESSAGE } from '@/lib/config';
import { normalizeEmail } from '@/lib/auth/email';
import { requestSignInCode, verifySignInCode } from '@/lib/auth/otp';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export type LoginState = { step: 'email' | 'code'; email: string; message?: string; error?: string };

/** One action for the whole sign-in form: intent = request | verify | restart. */
export async function loginAction(prev: LoginState, form: FormData): Promise<LoginState> {
  const intent = String(form.get('intent') ?? 'request');
  const rawEmail = String(form.get('email') ?? prev.email);

  if (intent === 'restart') return { step: 'email', email: prev.email };

  if (intent === 'request') {
    const email = normalizeEmail(rawEmail);
    if (!email) return { step: 'email', email: rawEmail, error: 'Enter a valid email address.' };
    await requestSignInCode(email, {
      admin: createAdminClient(),
      auth: await createClient(),
      onSendError: (msg) => console.error(`[login] Supabase could not send a sign-in code: ${msg}`),
    });
    // Same answer whether or not they're on the roster (spec section 2).
    return { step: 'code', email, message: GENERIC_CODE_MESSAGE };
  }

  const result = await verifySignInCode(rawEmail, String(form.get('code') ?? ''), {
    admin: createAdminClient(),
    auth: await createClient(),
  });
  if (!result.ok) return { step: 'code', email: rawEmail, message: prev.message, error: result.message };
  redirect('/');
}
