'use server';

import { redirect } from 'next/navigation';
import { GENERIC_CODE_MESSAGE } from '@/lib/config';
import { normalizeEmail } from '@/lib/auth/email';
import { signInWithAccessCode } from '@/lib/auth/access-code';
import { requestSignInCode, verifySignInCode } from '@/lib/auth/otp';
import { accessPepper } from '@/lib/auth/pepper';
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
      onSendError: (msg) => console.error(`[login] sign-in code NOT sent: ${msg}`),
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


export type AccessState = { error?: string };

/** Sign in with an email + an admin-issued access code (no email is sent). */
export async function accessCodeLoginAction(_prev: AccessState, form: FormData): Promise<AccessState> {
  const result = await signInWithAccessCode(
    { admin: createAdminClient(), auth: await createClient(), pepper: accessPepper() },
    String(form.get('email') ?? ''),
    String(form.get('code') ?? ''),
  );
  if (!result.ok) return { error: result.message };
  redirect('/');
}
