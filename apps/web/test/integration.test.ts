/**
 * Integration tests against a LOCAL Supabase (npm run db:start). They exercise
 * the real auth server, real emails (captured by Mailpit), and the real Row
 * Level Security policies. Skipped automatically if local Supabase isn't running.
 */
import { execSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '@/lib/database.types';
import { requestSignInCode, verifySignInCode } from '@/lib/auth/otp';
import { createAccessCode, checkAccessCode, signInWithAccessCode, signInWithChecked } from '@/lib/auth/access-code';
import { signedInAt } from '@/lib/auth/session-age';
import { addToRoster, removeFromRoster, setActive, setRole } from '@/lib/roster/service';

type Db = SupabaseClient<Database>;

function localSupabase(): { url: string; publishable: string; secret: string; mailpit: string } | null {
  try {
    const out = execSync('npx supabase status -o json', { cwd: '../..', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 });
    const s = JSON.parse(out.toString());
    return { url: s.API_URL, publishable: s.PUBLISHABLE_KEY, secret: s.SECRET_KEY, mailpit: s.MAILPIT_URL };
  } catch {
    return null;
  }
}
const env = localSupabase();
const d = env ? describe : describe.skip;

const runId = Date.now().toString(36);
const mail = (name: string) => `${name}.${runId}@example.test`;

d('against local Supabase', () => {
  let admin: Db;
  const anonClient = () => createClient<Database>(env!.url, env!.publishable, { auth: { persistSession: false, autoRefreshToken: false } });

  async function latestCode(email: string): Promise<string | null> {
    for (let i = 0; i < 20; i++) {
      const res = await fetch(`${env!.mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}&limit=1`);
      const body = (await res.json()) as { messages?: { ID: string }[] };
      const id = body.messages?.[0]?.ID;
      if (id) {
        const msg = (await (await fetch(`${env!.mailpit}/api/v1/message/${id}`)).json()) as { Text?: string; HTML?: string };
        const m = /\b(\d{6})\b/.exec(`${msg.Text ?? ''} ${msg.HTML ?? ''}`);
        if (m) return m[1]!;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return null;
  }
  async function clearMail(email: string) {
    await fetch(`${env!.mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`, { method: 'DELETE' });
  }
  async function userId(email: string): Promise<string> {
    const { data } = await admin.from('users').select('id').eq('email', email).single();
    return data!.id;
  }
  /** Full code login; returns a client signed in as that user. */
  async function signIn(email: string): Promise<Db> {
    await clearMail(email);
    const auth = anonClient();
    expect(await requestSignInCode(email, { admin, auth, onSendError: (m) => console.error('SEND ERROR', m) })).toBe('sent');
    const code = await latestCode(email);
    expect(code).toMatch(/^\d{6}$/);
    expect(await verifySignInCode(email, code!, { admin, auth })).toEqual({ ok: true });
    return auth;
  }

  beforeAll(async () => {
    admin = createClient<Database>(env!.url, env!.secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const res = await addToRoster(admin, [
      { email: mail('admin'), firstName: 'Ada', lastName: 'Admin' },
      { email: mail('aaron'), firstName: 'Aaron', lastName: 'Adams' },
      { email: mail('maya'), firstName: 'Maya', lastName: 'Brooks' },
      { email: mail('gone'), firstName: 'Gus', lastName: 'Gone' },
    ]);
    expect(res.failed).toEqual([]);
    await setRole(admin, await userId(mail('admin')), 'admin');
  });

  afterAll(async () => {
    // Leave the local database as we found it.
    await admin.from('terms').delete().like('name', `Test ${runId}`);
    const { data } = await admin.from('users').select('id').like('email', `%.${runId}@example.test`);
    for (const u of data ?? []) await admin.auth.admin.deleteUser(u.id);
    await admin.from('otp_requests').delete().like('email', `%.${runId}@example.test`);
  });

  beforeEach(async () => {
    // Fresh rate-limit history for each test.
    await admin.from('otp_requests').delete().like('email', `%.${runId}@example.test`);
  });

  describe('email-code login (spec section 2)', () => {
    it('a roster member gets a 6-digit code and signs in', async () => {
      const auth = await signIn(mail('aaron'));
      const { data } = await auth.auth.getClaims();
      expect(data?.claims.email).toBe(mail('aaron'));
      // The sign-in time we use for the 30-day limit is in the token.
      expect(signedInAt(data!.claims)).toBeGreaterThan(Date.now() / 1000 - 120);
    });

    it('a wrong server key is reported as a lookup failure, not "not on the roster"', async () => {
      const wrong = createClient<Database>(env!.url, env!.publishable, { auth: { persistSession: false, autoRefreshToken: false } });
      const logged: string[] = [];
      expect(await requestSignInCode(mail('aaron'), { admin: wrong, auth: anonClient(), onSendError: (m) => logged.push(m) })).toBe('lookup_failed');
      expect(logged[0]).toMatch(/SUPABASE_SECRET_KEY/);
    });

    it('someone not on the roster gets no email (and no account)', async () => {
      const stranger = mail('stranger');
      expect(await requestSignInCode(stranger, { admin, auth: anonClient() })).toBe('not_on_roster');
      await new Promise((r) => setTimeout(r, 1000));
      expect(await latestCode(stranger).catch(() => null)).toBeNull();
      // Even calling Supabase directly can't create an account: sign-ups are off.
      const { error } = await anonClient().auth.signInWithOtp({ email: stranger, options: { shouldCreateUser: true } });
      expect(error).not.toBeNull();
    });

    it('wrong codes count down, and 5 wrong guesses lock that code', async () => {
      const email = mail('maya');
      await clearMail(email);
      const auth = anonClient();
      expect(await requestSignInCode(email, { admin, auth })).toBe('sent');
      const code = (await latestCode(email))!;
      const wrong = code === '000000' ? '111111' : '000000';
      expect(await verifySignInCode(email, wrong, { admin, auth })).toEqual({ ok: false, message: "That code isn't right. 4 tries left." });
      for (let i = 0; i < 4; i++) await verifySignInCode(email, wrong, { admin, auth });
      expect(await verifySignInCode(email, code, { admin, auth })).toEqual({ ok: false, message: 'Too many wrong tries. Request a new code.' });
    });

    it('a code that fails to send does not use up the hourly limit', async () => {
      const email = mail('maya');
      const broken = { auth: { signInWithOtp: async () => ({ error: { status: 504, code: 'request_timeout', message: 'context deadline exceeded' } }) } } as unknown as Db;
      for (let i = 0; i < 7; i++) expect(await requestSignInCode(email, { admin, auth: broken })).toBe('send_failed');
      const { count } = await admin.from('otp_requests').select('id', { count: 'exact', head: true }).eq('email', email);
      expect(count).toBe(0);
    });

    it('at most 5 code requests per email per hour', async () => {
      const email = mail('maya');
      const rows = Array.from({ length: 5 }, () => ({ email }));
      await admin.from('otp_requests').insert(rows);
      expect(await requestSignInCode(email, { admin, auth: anonClient() })).toBe('rate_limited');
    });

    it('a used code cannot be used again', async () => {
      const email = mail('aaron');
      await clearMail(email);
      const auth = anonClient();
      await requestSignInCode(email, { admin, auth });
      const code = (await latestCode(email))!;
      expect(await verifySignInCode(email, code, { admin, auth })).toEqual({ ok: true });
      expect(await verifySignInCode(email, code, { admin, auth: anonClient() })).toEqual({
        ok: false,
        message: 'That code has expired or is wrong. Request a new code.',
      });
    });

    it('codes expire after 10 minutes', async () => {
      const email = mail('aaron');
      await clearMail(email);
      const auth = anonClient();
      await requestSignInCode(email, { admin, auth });
      const code = (await latestCode(email))!;
      const later = () => new Date(Date.now() + 11 * 60_000);
      expect((await verifySignInCode(email, code, { admin, auth, now: later })).ok).toBe(false);
    });

    it('a deactivated RA loses access at once and cannot get a new code', async () => {
      const email = mail('gone');
      const auth = await signIn(email);
      const id = await userId(email);
      expect((await auth.from('users').select('id').eq('id', id)).data).toHaveLength(1);

      await setActive(admin, id, false);
      // Their still-valid token now reads nothing (RLS checks "active").
      expect((await auth.from('users').select('id').eq('id', id)).data).toEqual([]);
      expect((await auth.rpc('roster_names')).data).toEqual([]);
      // Banned: the session can't be refreshed.
      const { error: refreshError } = await auth.auth.refreshSession();
      expect(refreshError).not.toBeNull();
      // And no new code is sent.
      expect(await requestSignInCode(email, { admin, auth: anonClient() })).toBe('not_on_roster');

      // Reactivating restores sign-in.
      await setActive(admin, id, true);
      await signIn(email);
    });

    it('a deleted RA cannot sign in', async () => {
      const email = mail('temp');
      await addToRoster(admin, [{ email, firstName: 'Temp', lastName: '' }]);
      const id = await userId(email);
      await removeFromRoster(admin, id);
      expect(await requestSignInCode(email, { admin, auth: anonClient() })).toBe('not_on_roster');
      expect((await admin.auth.admin.getUserById(id)).data.user).toBeNull();
    });

    it("won't remove the last admin", async () => {
      const { data: admins } = await admin.from('users').select('id').eq('role', 'admin').eq('active', true);
      if ((admins ?? []).length === 1) {
        await expect(setRole(admin, admins![0]!.id, 'ra')).rejects.toThrow(/only active admin/);
      }
    });
  });

  describe('Row Level Security (spec section 9)', () => {
    let aaron: Db;
    let maya: Db;
    let adminUser: Db;
    let termId: string;

    beforeAll(async () => {
      aaron = await signIn(mail('aaron'));
      maya = await signIn(mail('maya'));
      adminUser = await signIn(mail('admin'));
      const { data: term, error } = await adminUser
        .from('terms')
        .insert({ name: `Test ${runId}`, start_date: '2026-08-24', end_date: '2026-12-13', status: 'collecting' })
        .select('id')
        .single();
      expect(error).toBeNull();
      termId = term!.id;
      const members = [mail('aaron'), mail('maya')].map(async (e) => ({ term_id: termId, user_id: await userId(e) }));
      expect((await adminUser.from('term_members').insert(await Promise.all(members))).error).toBeNull();
    });

    it('signed-out visitors can read nothing', async () => {
      const anon = anonClient();
      for (const t of ['users', 'terms', 'preferences', 'comments', 'schedules', 'otp_requests'] as const) {
        const { data } = await anon.from(t).select('*').limit(1);
        expect(data ?? []).toEqual([]);
      }
    });

    it('an RA sees only their own user row, but can list roster names (no emails)', async () => {
      const { data } = await aaron.from('users').select('email');
      expect(data).toEqual([{ email: mail('aaron') }]);
      const { data: names } = await aaron.rpc('roster_names');
      expect(names!.some((n) => n.first_name === 'Maya')).toBe(true);
      expect(Object.keys(names![0]!)).toEqual(['id', 'first_name', 'last_name']);
    });

    it('an RA cannot promote themselves or change terms', async () => {
      const id = await userId(mail('aaron'));
      await aaron.from('users').update({ role: 'admin' }).eq('id', id);
      expect((await admin.from('users').select('role').eq('id', id).single()).data!.role).toBe('ra');
      const { error } = await aaron.from('terms').insert({ name: 'x', start_date: '2026-01-01', end_date: '2026-01-02' });
      expect(error).not.toBeNull();
    });

    it('RAs write only their own preferences, only while the term is open', async () => {
      const aaronId = await userId(mail('aaron'));
      const mayaId = await userId(mail('maya'));
      expect((await aaron.from('preferences').insert({ term_id: termId, user_id: aaronId, date: '2026-09-02', kind: 'top' })).error).toBeNull();
      // Not as someone else
      expect((await aaron.from('preferences').insert({ term_id: termId, user_id: mayaId, date: '2026-09-03', kind: 'top' })).error).not.toBeNull();
      // Maya can't see Aaron's
      expect((await maya.from('preferences').select('*').eq('term_id', termId)).data).toEqual([]);
      // Admin sees everything
      expect((await adminUser.from('preferences').select('*').eq('term_id', termId)).data).toHaveLength(1);
      // After the deadline: locked
      await adminUser.from('terms').update({ submission_deadline: new Date(Date.now() - 60_000).toISOString() }).eq('id', termId);
      expect((await aaron.from('preferences').insert({ term_id: termId, user_id: aaronId, date: '2026-09-04', kind: 'top' })).error).not.toBeNull();
      const del = await aaron.from('preferences').delete().eq('term_id', termId).eq('user_id', aaronId).select();
      expect(del.data).toEqual([]);
      await adminUser.from('terms').update({ submission_deadline: null }).eq('id', termId);
    });

    it('RAs can write their comment text but not approve their own rules', async () => {
      const aaronId = await userId(mail('aaron'));
      const ins = await aaron
        .from('comments')
        .insert({ term_id: termId, user_id: aaronId, text: 'I prefer Wednesdays', approved: true, parsed_rules: [] })
        .select('approved, parsed_rules')
        .single();
      expect(ins.error).toBeNull();
      expect(ins.data).toEqual({ approved: false, parsed_rules: null });
      // Admin approves; RA edits text → approval resets.
      await adminUser.from('comments').update({ approved: true, parsed_rules: [{ type: 'spread_out', strength: 2 }] }).eq('term_id', termId).eq('user_id', aaronId);
      const upd = await aaron.from('comments').update({ text: 'I prefer Thursdays' }).eq('term_id', termId).eq('user_id', aaronId).select('approved, parsed_rules').single();
      expect(upd.data).toEqual({ approved: false, parsed_rules: [{ type: 'spread_out', strength: 2 }] });
    });

    it('RAs see only a published schedule; only one can be published per term', async () => {
      const { data: run } = await adminUser.from('runs').insert({ term_id: termId, seed: 1, settings_snapshot: {} }).select('id').single();
      const base = { run_id: run!.id, term_id: termId, base_score: 1, assignments: {}, per_ra_stats: {} };
      await adminUser.from('schedules').insert([{ ...base, rank: 1 }, { ...base, rank: 2 }]);
      expect((await aaron.from('schedules').select('id').eq('term_id', termId)).data).toEqual([]);
      expect((await aaron.from('runs').select('id').eq('term_id', termId)).data).toEqual([]);
      await adminUser.from('schedules').update({ is_published: true }).eq('term_id', termId).eq('rank', 1);
      expect((await aaron.from('schedules').select('rank').eq('term_id', termId)).data).toEqual([{ rank: 1 }]);
      const second = await adminUser.from('schedules').update({ is_published: true }).eq('term_id', termId).eq('rank', 2);
      expect(second.error?.message).toMatch(/duplicate key|unique/);
    });

    it('RAs mark their own form submitted only while the term is open', async () => {
      const aaronId = await userId(mail('aaron'));
      const r = await aaron.rpc('set_submitted', { t: termId, submitted: true });
      expect(r.error).toBeNull();
      expect((await admin.from('term_members').select('submitted_at').eq('term_id', termId).eq('user_id', aaronId).single()).data!.submitted_at).not.toBeNull();
      await adminUser.from('terms').update({ status: 'generating' }).eq('id', termId);
      expect((await aaron.rpc('set_submitted', { t: termId, submitted: false })).error?.message).toMatch(/closed/);
      await adminUser.from('terms').update({ status: 'collecting' }).eq('id', termId);
      // term_roster gives names to members, nothing to outsiders
      expect((await aaron.rpc('term_roster', { t: termId })).data).toHaveLength(2);
    });

    it('fake (simulator) users can never get a code', async () => {
      const email = mail('fake');
      await addToRoster(admin, [{ email, firstName: 'Fake', lastName: '' }]);
      await admin.from('users').update({ is_fake: true }).eq('email', email);
      expect(await requestSignInCode(email, { admin, auth: anonClient() })).toBe('not_on_roster');
    });

    it('RAs cannot touch sign-in bookkeeping', async () => {
      expect((await aaron.from('otp_requests').select('*')).data ?? []).toEqual([]);
      expect((await aaron.from('otp_requests').insert({ email: 'x@y.z' })).error).not.toBeNull();
    });
  });

  describe('access codes: signing in without email', () => {
    const pepper = 'test-pepper';
    const deps = () => ({ admin, auth: anonClient(), pepper });
    const emailOf = (name: string) => mail(name);

    it('a code signs the right person in, with a real session, and sends no email', async () => {
      const email = emailOf('aaron');
      await clearMail(email);
      const made = await createAccessCode({ admin, pepper }, await userId(email), null);
      expect(made.formatted).toMatch(/^[2-9A-HJKMNP-Z]{5}-[2-9A-HJKMNP-Z]{5}$/);
      const { data: row } = await admin.from('access_codes').select('code_hash').eq('user_id', await userId(email)).single();
      expect(row!.code_hash).not.toContain(made.code); // only a keyed hash is stored
      const d = deps();
      expect(await signInWithAccessCode(d, email.toUpperCase(), made.formatted.toLowerCase())).toEqual({ ok: true });
      const { data } = await d.auth.auth.getClaims();
      expect(data?.claims.email).toBe(email);
      expect(signedInAt(data!.claims)).toBeGreaterThan(Date.now() / 1000 - 120);
      // Supabase sent nothing: signing in by code doesn't touch the email limit.
      const res = await fetch(`${env!.mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
      expect(((await res.json()) as { messages_count?: number }).messages_count ?? 0).toBe(0);
    });

    it('works once only', async () => {
      const email = emailOf('maya');
      const made = await createAccessCode({ admin, pepper }, await userId(email), null);
      expect(await signInWithAccessCode(deps(), email, made.code)).toEqual({ ok: true });
      const again = await signInWithAccessCode(deps(), email, made.code);
      expect(again.ok).toBe(false);
    });

    it('a new code cancels the older unused one', async () => {
      const email = emailOf('maya');
      const id = await userId(email);
      const first = await createAccessCode({ admin, pepper }, id, null);
      const second = await createAccessCode({ admin, pepper }, id, null);
      expect((await signInWithAccessCode(deps(), email, first.code)).ok).toBe(false);
      expect((await signInWithAccessCode(deps(), email, second.code)).ok).toBe(true);
    });

    it("someone else's email can't use the code, and guessing locks it after 5 wrong tries", async () => {
      const aaron = emailOf('aaron');
      const maya = emailOf('maya');
      const made = await createAccessCode({ admin, pepper }, await userId(aaron), null);
      // Maya's email with Aaron's real code: refused.
      expect((await signInWithAccessCode(deps(), maya, made.code)).ok).toBe(false);
      // Wrong guesses against Aaron's email count toward his code's lockout.
      for (let i = 0; i < 5; i++) expect((await signInWithAccessCode(deps(), aaron, 'ZZZZZZZZZZ')).ok).toBe(false);
      const locked = await signInWithAccessCode(deps(), aaron, made.code);
      expect(locked.ok).toBe(false);
      // A fresh code works again.
      const fresh = await createAccessCode({ admin, pepper }, await userId(aaron), null);
      expect((await signInWithAccessCode(deps(), aaron, fresh.code)).ok).toBe(true);
    });

    it('expires after the configured days', async () => {
      const email = emailOf('aaron');
      const made = await createAccessCode({ admin, pepper }, await userId(email), null);
      const later = () => new Date(Date.now() + 8 * 86_400_000);
      expect((await signInWithAccessCode({ ...deps(), now: later }, email, made.code)).ok).toBe(false);
      expect((await signInWithAccessCode(deps(), email, made.code)).ok).toBe(true);
    });

    it('a link (code only, no email) shows who it is for, and only signs in when used', async () => {
      const email = emailOf('maya');
      const made = await createAccessCode({ admin, pepper }, await userId(email), null);
      const d = deps();
      const checked = await checkAccessCode(d, made.code);
      expect(checked).toMatchObject({ ok: true, firstName: 'Maya', email });
      // Checking (what a link preview does) doesn't use the code up.
      expect((await checkAccessCode(d, made.code)).ok).toBe(true);
      if (checked.ok) expect(await signInWithChecked(d, checked)).toEqual({ ok: true });
      expect((await checkAccessCode(d, made.code)).ok).toBe(false);
    });

    it('deactivated and fake people cannot use a code', async () => {
      const gone = emailOf('gone');
      const made = await createAccessCode({ admin, pepper }, await userId(gone), null);
      await setActive(admin, await userId(gone), false);
      expect((await signInWithAccessCode(deps(), gone, made.code)).ok).toBe(false);
      expect((await checkAccessCode(deps(), made.code)).ok).toBe(false);
      await setActive(admin, await userId(gone), true);
      const fake = emailOf('fake');
      const fakeCode = await createAccessCode({ admin, pepper }, await userId(fake), null);
      expect((await signInWithAccessCode(deps(), fake, fakeCode.code)).ok).toBe(false);
    });

    it('signed-in people cannot read the code table', async () => {
      const aaron = await signIn(emailOf('aaron'));
      const r = await aaron.from('access_codes').select('*');
      expect(r.error !== null || (r.data ?? []).length === 0).toBe(true);
      expect((await anonClient().from('access_codes').select('*')).data ?? []).toEqual([]);
    });
  });

  describe('feedback', () => {
    it('RAs can send feedback as themselves, cannot read it, and admins can', async () => {
      const aaron = await signIn(mail('aaron'));
      const maya = await signIn(mail('maya'));
      const boss = await signIn(mail('admin'));
      const aaronId = await userId(mail('aaron'));
      expect((await aaron.from('feedback').insert({ user_id: aaronId, message: 'The calendar was clear.', page: '/terms/x/preferences' })).error).toBeNull();
      expect((await aaron.from('feedback').insert({ user_id: await userId(mail('maya')), message: 'pretending' })).error).not.toBeNull();
      expect((await aaron.from('feedback').insert({ user_id: aaronId, message: '   ' })).error).not.toBeNull();
      expect((await aaron.from('feedback').select('*')).data ?? []).toEqual([]);
      expect((await maya.from('feedback').select('*')).data ?? []).toEqual([]);
      const seen = await boss.from('feedback').select('message, users!inner(first_name)').eq('user_id', aaronId);
      expect(seen.data).toEqual([{ message: 'The calendar was clear.', users: { first_name: 'Aaron' } }]);
      await boss.from('feedback').delete().eq('user_id', aaronId);
    });
  });

});
