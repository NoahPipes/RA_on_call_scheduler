# @ra/web

Next.js 16 (App Router) + Tailwind 4 + Supabase. Setup: [`docs/SETUP.md`](../../docs/SETUP.md).

## Security model

- **Keys:** the publishable key is public. `SUPABASE_SECRET_KEY` is read only in
  `lib/supabase/admin.ts`, which imports `server-only` (the build fails if
  browser code imports it). The build output is checked to contain no secret.
- **Login:** `lib/auth/otp.ts`. Only active roster members get a code; everyone
  sees the same message. 5 code requests per email per hour, 5 wrong guesses
  per code, codes valid 10 minutes and single-use, sessions end 30 days after
  the code was entered (`proxy.ts` checks the token's `amr` timestamp).
- **Deactivating** someone bans their auth user (no new codes, no token
  refresh) and Row Level Security stops their data access on the next request;
  pages sign them out on their next load.
- **Row Level Security** (`supabase/migrations/…_init.sql`): RAs read/write only
  their own preferences and comments, only while the term is collecting and
  before the deadline; they can't approve their own comment rules; they read
  only the published schedule. Admins can do everything; signed-out visitors
  nothing.
- Every server action re-checks the caller is an admin before using the secret key.

## Tests

`npm test -w @ra/web`: unit tests always; integration tests against local
Supabase when it's running (`npm run db:start`), otherwise skipped.
`e2e/smoke.cjs` drives the real UI in a browser (instructions at its top).
