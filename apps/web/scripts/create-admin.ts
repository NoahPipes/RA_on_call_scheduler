/**
 * One-time bootstrap: put the first admin (you) on the roster.
 *   npm run create-admin -- --email you@umsystem.edu --first Noah --last Pipes
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from apps/web/.env.local.
 */
import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../lib/database.types';
import { normalizeEmail } from '../lib/auth/email';
import { addToRoster, setActive, setRole } from '../lib/roster/service';

const { values } = parseArgs({ options: { email: { type: 'string' }, first: { type: 'string' }, last: { type: 'string' } } });
const email = normalizeEmail(values.email ?? '');
if (!email || !values.first) {
  console.error('Usage: npm run create-admin -- --email you@school.edu --first Firstname [--last Lastname]');
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY. Fill in apps/web/.env.local first (see docs/SETUP.md).');
  process.exit(1);
}
const admin = createClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

const res = await addToRoster(admin, [{ email, firstName: values.first, lastName: values.last ?? '' }]);
if (res.failed.length) {
  console.error(res.failed.join('\n'));
  process.exit(1);
}
const { data: row } = await admin.from('users').select('id').eq('email', email).single();
await setRole(admin, row!.id, 'admin');
await setActive(admin, row!.id, true);
console.log(`${email} is now an active admin. Start the app and sign in with that email.`);
