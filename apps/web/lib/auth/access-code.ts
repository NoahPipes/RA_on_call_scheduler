/**
 * Admin-issued sign-in codes: a way in that doesn't depend on email.
 *
 * The admin creates a one-time code for an RA and hands it over (in person, a
 * group chat, a printed sheet). The RA types it, or opens a link containing it.
 * Only a keyed hash is stored; the code is shown once. A code works once, for a
 * limited time, and a wrong guess (with an email) counts toward a lockout.
 *
 * To make a real session without sending anything, the server asks Supabase for
 * a one-time sign-in token for that user (generateLink: no email is sent) and
 * redeems it straight away (verifyOtp), which sets the normal session cookies.
 */
import { createHmac, randomInt } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { AUTH_CONFIG } from '@/lib/config';
import { normalizeEmail } from './email';

type Db = SupabaseClient<Database>;

/** 31 characters: no 0/O, 1/I/L, so a code read aloud or from paper isn't misread. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function generateCode(length: number = AUTH_CONFIG.accessCodeLength): string {
  let out = '';
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

/** Upper-case, letters and digits only (people type spaces and dashes). */
export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** "ABCDE-FGHJK" for display. */
export function formatCode(code: string): string {
  return code.length > 5 ? `${code.slice(0, 5)}-${code.slice(5)}` : code;
}

export function hashCode(code: string, pepper: string): string {
  return createHmac('sha256', pepper).update(code).digest('hex');
}

export type AccessDeps = {
  /** Service-role client. */
  admin: Db;
  /** Cookie-bound client that should end up signed in. */
  auth: Db;
  /** Secret that keys the hash. In the app: SUPABASE_SECRET_KEY (server-only). */
  pepper: string;
  now?: () => Date;
  limits?: Partial<typeof AUTH_CONFIG>;
};

const GENERIC = "That code isn't right, or it has expired. Ask your hall director for a new one.";

export type CreatedCode = { code: string; formatted: string; expiresAt: string };

/** Make a fresh code for one person. Their older unused codes stop working. */
export async function createAccessCode(deps: Pick<AccessDeps, 'admin' | 'pepper' | 'now' | 'limits'>, userId: string, createdBy: string | null): Promise<CreatedCode> {
  const limits = { ...AUTH_CONFIG, ...deps.limits };
  const now = deps.now?.() ?? new Date();
  await deps.admin.from('access_codes').delete().eq('user_id', userId).is('used_at', null);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode(limits.accessCodeLength);
    const expiresAt = new Date(now.getTime() + limits.accessCodeValidDays * 86_400_000).toISOString();
    const { error } = await deps.admin
      .from('access_codes')
      .insert({ user_id: userId, code_hash: hashCode(code, deps.pepper), expires_at: expiresAt, created_by: createdBy });
    if (!error) return { code, formatted: formatCode(code), expiresAt };
    if (error.code !== '23505') throw new Error(error.message); // 23505 = the (astronomically unlikely) hash collision
  }
  throw new Error('Could not create a code. Try again.');
}

export type Checked =
  | { ok: true; codeId: number; userId: string; email: string; firstName: string }
  | { ok: false; message: string };

/**
 * Check a code without using it up. With an email (the typed flow), the code
 * must belong to that person, and wrong guesses count toward a lockout.
 */
export async function checkAccessCode(deps: AccessDeps, rawCode: string, rawEmail?: string): Promise<Checked> {
  const limits = { ...AUTH_CONFIG, ...deps.limits };
  const now = deps.now?.() ?? new Date();
  const code = normalizeCode(rawCode);
  if (code.length !== limits.accessCodeLength) return { ok: false, message: `Enter the ${limits.accessCodeLength}-character code.` };

  let emailUser: { id: string } | null = null;
  if (rawEmail !== undefined) {
    const email = normalizeEmail(rawEmail);
    if (!email) return { ok: false, message: 'Enter a valid email address.' };
    const { data } = await deps.admin.from('users').select('id, active, is_fake').eq('email', email).maybeSingle();
    if (!data || !data.active || data.is_fake) return { ok: false, message: GENERIC };
    emailUser = data;
  }

  const { data: row } = await deps.admin
    .from('access_codes')
    .select('id, user_id, expires_at, used_at, failed_attempts')
    .eq('code_hash', hashCode(code, deps.pepper))
    .maybeSingle();

  const wrongPerson = !!row && !!emailUser && row.user_id !== emailUser.id;
  if (!row || wrongPerson) {
    // Count the miss against that person's newest unused code, so guessing at one person's code locks it.
    if (emailUser) {
      const { data: theirs } = await deps.admin
        .from('access_codes')
        .select('id, failed_attempts')
        .eq('user_id', emailUser.id)
        .is('used_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (theirs) await deps.admin.from('access_codes').update({ failed_attempts: theirs.failed_attempts + 1 }).eq('id', theirs.id);
    }
    return { ok: false, message: GENERIC };
  }
  if (row.used_at !== null || new Date(row.expires_at) <= now || row.failed_attempts >= limits.accessCodeMaxWrongGuesses) {
    return { ok: false, message: GENERIC };
  }
  // The right code, but a locked-out person (too many wrong guesses on their codes) can't use it either.
  const { data: user } = await deps.admin.from('users').select('id, email, first_name, active, is_fake').eq('id', row.user_id).maybeSingle();
  if (!user || !user.active || user.is_fake) return { ok: false, message: GENERIC };
  return { ok: true, codeId: row.id, userId: user.id, email: user.email, firstName: user.first_name };
}

/** Use the code up and start a session. Call only after checkAccessCode succeeded. */
export async function signInWithChecked(deps: AccessDeps, checked: Extract<Checked, { ok: true }>): Promise<{ ok: true } | { ok: false; message: string }> {
  const now = deps.now?.() ?? new Date();
  // Atomic "use once": only one request can flip used_at from null.
  const { data: claimed } = await deps.admin
    .from('access_codes')
    .update({ used_at: now.toISOString() })
    .eq('id', checked.codeId)
    .is('used_at', null)
    .select('id');
  if (!claimed || claimed.length === 0) return { ok: false, message: GENERIC };

  const release = () => deps.admin.from('access_codes').update({ used_at: null }).eq('id', checked.codeId);
  const { data: link, error: linkError } = await deps.admin.auth.admin.generateLink({ type: 'magiclink', email: checked.email });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    await release();
    return { ok: false, message: 'Could not sign you in. Try again, or use an emailed code.' };
  }
  const { data, error } = await deps.auth.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
  if (error || !data.session) {
    await release();
    return { ok: false, message: 'Could not sign you in. Try again, or use an emailed code.' };
  }
  return { ok: true };
}

/** Typed flow: email + code. */
export async function signInWithAccessCode(deps: AccessDeps, rawEmail: string, rawCode: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const checked = await checkAccessCode(deps, rawCode, rawEmail);
  if (!checked.ok) return checked;
  return signInWithChecked(deps, checked);
}
