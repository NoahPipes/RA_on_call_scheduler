/**
 * One-time bootstrap: put the first admin (you) on the roster.
 *
 * Easiest (works in every terminal, including Windows PowerShell):
 *   npm run create-admin
 * and answer the questions. Or all at once:
 *   npm run create-admin -- --email you@umsystem.edu --first Noah --last Pipes
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from apps/web/.env.local.
 * Safe to run again: if you're already on the roster it just makes you an admin.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../lib/database.types';
import { normalizeEmail } from '../lib/auth/email';
import { addToRoster, setActive, setRole } from '../lib/roster/service';

const here = dirname(fileURLToPath(import.meta.url));
const webDir = join(here, '..');

function fail(lines: string[]): never {
  console.error(`\n✗ ${lines[0]}`);
  for (const l of lines.slice(1)) console.error(`  ${l}`);
  console.error('');
  process.exit(1);
}

/** Minimal .env reader (KEY=VALUE lines), so this works on every Node version. */
function loadEnvFile(path: string): boolean {
  if (!existsSync(path)) return false;
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return true;
}

async function main() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 20) fail([`Node.js ${process.versions.node} is too old.`, 'Install the "LTS" version from https://nodejs.org, then open a new terminal and try again.']);

  const envPath = join(webDir, '.env.local');
  const rootEnv = join(webDir, '..', '..', '.env.local');
  const loaded = loadEnvFile(envPath) || loadEnvFile(rootEnv);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!loaded && (!url || !secret)) {
    fail([
      `Couldn't find ${envPath}`,
      'Copy apps/web/.env.example to apps/web/.env.local and fill in your Supabase values (SETUP.md, step B4).',
      'Make sure the file is named exactly ".env.local" (Windows sometimes adds ".txt": turn on "File name extensions" in Explorer\'s View menu to check).',
    ]);
  }
  if (!url || url.includes('...')) fail(['NEXT_PUBLIC_SUPABASE_URL is missing in apps/web/.env.local.', 'It looks like https://abcdefgh.supabase.co (Supabase → Project Settings → API Keys / Data API).']);
  if (!/^https?:\/\//.test(url)) fail([`NEXT_PUBLIC_SUPABASE_URL should start with https:// (got "${url}").`]);
  if (!secret || secret.includes('...')) fail(['SUPABASE_SECRET_KEY is missing in apps/web/.env.local.', 'Use the Secret key (sb_secret_…) or, on older projects, the service_role key, not the publishable/anon key.']);
  if (secret.startsWith('sb_publishable_')) fail(['SUPABASE_SECRET_KEY contains the publishable key.', 'Use the Secret key (sb_secret_…) from Project Settings → API Keys.']);

  // Who to make admin: flags, or ask.
  const { values } = parseArgs({
    options: { email: { type: 'string' }, first: { type: 'string' }, last: { type: 'string' } },
    strict: false,
  });
  let email = typeof values.email === 'string' ? values.email : '';
  let first = typeof values.first === 'string' ? values.first : '';
  let last = typeof values.last === 'string' ? values.last : '';
  if (!email || !first) {
    // Read answers line by line (works when typing and when answers are piped in).
    const rl = createInterface({ input: process.stdin, terminal: false });
    const lines = rl[Symbol.asyncIterator]();
    const ask = async (q: string) => {
      process.stdout.write(q);
      const r = await lines.next();
      if (r.done) fail(['No answer was typed. Run the command again and type your answers.']);
      return String(r.value).trim();
    };
    console.log('\nLet’s make you the first admin.\n');
    if (!email) email = await ask('Your email (the one you will sign in with): ');
    if (!first) first = await ask('Your first name: ');
    if (!last && typeof values.last !== 'string') last = await ask('Your last name (optional, press Enter to skip): ');
    rl.close();
  }
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) fail([`"${email}" doesn't look like an email address.`]);
  if (!first.trim()) fail(['A first name is required.']);

  const admin = createClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

  // Check the connection, the key, and that the database files were run.
  console.log(`\nChecking ${url} …`);
  let check;
  try {
    check = await admin.from('users').select('id, is_fake').limit(1);
  } catch (e) {
    fail([`Couldn't reach ${url}.`, 'Check NEXT_PUBLIC_SUPABASE_URL for typos, and that the Supabase project is not paused (open the dashboard and click Restore if it is).', `(${e instanceof Error ? e.message : e})`]);
  }
  if (check.error) {
    const msg = `${check.error.code ?? ''} ${check.error.message}`;
    if (/fetch failed|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|network/i.test(msg)) {
      fail([`Couldn't reach ${url}.`, 'Check NEXT_PUBLIC_SUPABASE_URL for typos, your internet connection, and that the Supabase project is not paused (open the dashboard and click Restore if it is).']);
    }
    if (/42501|permission denied/i.test(msg)) {
      fail([
        'Supabase says "permission denied" on the users table.',
        'Most likely the THIRD database file has not been run: in Supabase → SQL Editor, run supabase/migrations/20261123000000_grant_api_roles.sql (SETUP.md, step B2).',
        'If you already ran it, check SUPABASE_SECRET_KEY is the Secret key (sb_secret_…), not the publishable key.',
      ]);
    }
    if (/Invalid API key|JWT|apikey|401|unauthorized/i.test(msg)) {
      fail(['Supabase rejected SUPABASE_SECRET_KEY.', 'Copy the Secret key again (Project Settings → API Keys → reveal) with no extra spaces or quotes.']);
    }
    if (/is_fake/.test(msg)) {
      fail(['The second database file has not been run yet.', 'In Supabase → SQL Editor, run supabase/migrations/20261121000000_submissions.sql (SETUP.md, step B2).']);
    }
    if (/PGRST205|42P01|does not exist|schema cache|Could not find the table/i.test(msg)) {
      fail(['The database tables are missing.', 'In Supabase → SQL Editor, run all the files in supabase/migrations/, in order (SETUP.md, step B2).']);
    }
    fail(['Supabase returned an error while checking the database:', msg]);
  }

  const res = await addToRoster(admin, [{ email: cleanEmail, firstName: first.trim(), lastName: last.trim() }]);
  if (res.failed.length) fail(['Could not add you to the roster:', ...res.failed]);
  const { data: row, error } = await admin.from('users').select('id').eq('email', cleanEmail).single();
  if (error || !row) fail(['You were added, but reading your account back failed:', error?.message ?? 'unknown error']);
  await setRole(admin, row.id, 'admin');
  await setActive(admin, row.id, true);
  console.log(`\n✓ ${cleanEmail} is now an active admin.`);
  console.log('  Next: npm run dev, open http://localhost:3000 and sign in with that email.\n');
}

main().catch((e) => fail(['Unexpected error:', e instanceof Error ? e.message : String(e)]));
