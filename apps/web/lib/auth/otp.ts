/**
 * Email-code login (spec section 2), restricted to the roster.
 *
 *  1. requestSignInCode: if the email is an active roster member and under the
 *     hourly limit, Supabase emails a 6-digit code. The caller always shows the
 *     same generic message, so the form never reveals who is on the roster.
 *  2. verifySignInCode: checks the code with Supabase (which sets the session
 *     cookies on `auth`), enforcing our 5-wrong-guesses-per-code limit.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { AUTH_CONFIG } from '@/lib/config';
import { normalizeEmail } from './email';

type Db = SupabaseClient<Database>;

export type OtpDeps = {
  /** Service-role client (roster lookup and rate-limit bookkeeping). */
  admin: Db;
  /** Client whose session should be signed in (cookie-bound in the app). */
  auth: Db;
  now?: () => Date;
  limits?: Partial<typeof AUTH_CONFIG>;
  /** Called with Supabase's error when a code could not be sent (for server logs). */
  onSendError?: (message: string) => void;
};

/** Internal outcome, for logs and tests only. Never shown to the visitor. */
export type RequestOutcome = 'sent' | 'invalid_email' | 'not_on_roster' | 'rate_limited' | 'send_failed' | 'lookup_failed';

export async function requestSignInCode(rawEmail: string, deps: OtpDeps): Promise<RequestOutcome> {
  const limits = { ...AUTH_CONFIG, ...deps.limits };
  const now = deps.now?.() ?? new Date();
  const email = normalizeEmail(rawEmail);
  if (!email) return 'invalid_email';

  const { data: user, error: lookupError } = await deps.admin.from('users').select('id, active, is_fake').eq('email', email).maybeSingle();
  if (lookupError) {
    // Not "not on the roster": the server itself is misconfigured (e.g. SUPABASE_SECRET_KEY holds the
    // wrong key, or the database files weren't run). The visitor still sees the same generic message.
    deps.onSendError?.(`roster lookup failed (${lookupError.code ?? lookupError.message}). Either SUPABASE_SECRET_KEY is not the Secret key (sb_secret_...), or the database files in supabase/migrations/ were not all run (the third one grants the table permissions). ${lookupError.message}`);
    return 'lookup_failed';
  }
  if (!user || !user.active || user.is_fake) return 'not_on_roster';

  const since = new Date(now.getTime() - 3_600_000).toISOString();
  const { count } = await deps.admin
    .from('otp_requests')
    .select('id', { count: 'exact', head: true })
    .eq('email', email)
    .gte('requested_at', since);
  if ((count ?? 0) >= limits.maxCodeRequestsPerHour) return 'rate_limited';

  const { data: logged } = await deps.admin.from('otp_requests').insert({ email, requested_at: now.toISOString() }).select('id').single();
  const send = () => deps.auth.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  let { error } = await send();
  // Supabase spaces out emails; if the wait is only a couple of seconds, wait and retry once.
  const wait = error?.code === 'over_email_send_rate_limit' ? Number(/after (\d+) seconds?/.exec(error.message)?.[1] ?? NaN) : NaN;
  if (Number.isFinite(wait) && wait <= 3) {
    await new Promise((r) => setTimeout(r, (wait + 1) * 1000));
    ({ error } = await send());
  }
  if (error) {
    // A code that was never sent must not count against the person's hourly limit.
    if (logged) await deps.admin.from('otp_requests').delete().eq('id', logged.id);
    deps.onSendError?.(`${error.status ?? ''} ${error.code ?? ''} ${error.message}`.trim());
    return 'send_failed';
  }
  return 'sent';
}

export type VerifyResult = { ok: true } | { ok: false; message: string };

export async function verifySignInCode(rawEmail: string, rawCode: string, deps: OtpDeps): Promise<VerifyResult> {
  const limits = { ...AUTH_CONFIG, ...deps.limits };
  const now = deps.now?.() ?? new Date();
  const email = normalizeEmail(rawEmail);
  const code = rawCode.replace(/\s+/g, '');
  if (!email) return { ok: false, message: 'Enter a valid email address.' };
  if (!new RegExp(`^\\d{${limits.codeLength}}$`).test(code)) {
    return { ok: false, message: `Enter the ${limits.codeLength}-digit code from the email.` };
  }

  const { data: latest } = await deps.admin
    .from('otp_requests')
    .select('id, requested_at, failed_attempts, used_at')
    .eq('email', email)
    .order('requested_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const expired =
    !latest ||
    latest.used_at !== null ||
    now.getTime() - new Date(latest.requested_at).getTime() > limits.codeValidMinutes * 60_000;
  if (expired) return { ok: false, message: 'That code has expired or is wrong. Request a new code.' };
  if (latest.failed_attempts >= limits.maxWrongGuessesPerCode) {
    return { ok: false, message: 'Too many wrong tries. Request a new code.' };
  }

  const { data, error } = await deps.auth.auth.verifyOtp({ email, token: code, type: 'email' });
  if (error || !data.session) {
    const failed = latest.failed_attempts + 1;
    await deps.admin.from('otp_requests').update({ failed_attempts: failed }).eq('id', latest.id);
    const left = limits.maxWrongGuessesPerCode - failed;
    return {
      ok: false,
      message: left > 0 ? `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong tries. Request a new code.',
    };
  }

  // Used codes can't be retried; and the admin may have removed them meanwhile.
  await deps.admin.from('otp_requests').update({ used_at: now.toISOString() }).eq('id', latest.id);
  const { data: user } = await deps.admin.from('users').select('active').eq('id', data.session.user.id).maybeSingle();
  if (!user?.active) {
    await deps.auth.auth.signOut();
    return { ok: false, message: 'That code has expired or is wrong. Request a new code.' };
  }
  return { ok: true };
}
