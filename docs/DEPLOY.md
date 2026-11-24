# Deploying (Phase 8)

Goal: the app at a public address (e.g. `https://ra-oncall.vercel.app`) that RAs
open on their phones, using your Supabase project and your email domain.

**Before this:** finish [`SETUP.md`](SETUP.md) Parts B and C (Supabase project,
all three database files, sign-in settings, your Resend email domain). Testing on
your laptop first (Part B6) is strongly recommended.

---

## 1. Put the code on GitHub's main branch

The work so far is on the branch `claude/festive-lamport-e39geo`. On GitHub,
open the repository → **Pull requests → New pull request**, choose that branch,
create it, and **Merge**. (Or ask me to open the pull request for you.)

## 2. Create the Vercel project (free "Hobby" plan)

1. Go to <https://vercel.com> → **Sign Up** → *Continue with GitHub*.
2. **Add New… → Project** → find `RA_on_call_scheduler` → **Import**.
   (If it's not listed, click *Adjust GitHub App Permissions* and give Vercel
   access to that repository.)
3. On the configure screen:
   - **Root Directory:** click *Edit* and choose **`apps/web`**. Leave
     *"Include files outside the root directory"* turned **on**. (The app uses
     the shared packages in `packages/`.)
   - **Framework Preset:** Next.js (detected automatically). Install and build
     commands come from `apps/web/vercel.json`, so leave them alone.
4. Open **Environment Variables** and add these (copy names exactly):

| Name | Value | Secret? |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL | no |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` | no (public) |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` | **yes** |
| `SMTP_HOST` | `smtp.resend.com` | no |
| `SMTP_PORT` | `465` | no |
| `SMTP_USER` | `resend` | no |
| `SMTP_PASS` | your Resend `re_…` key | **yes** |
| `EMAIL_FROM` | `RA On-Call <oncall@mail.yourdomain.com>` | no |
| `APP_URL` | your Vercel address, e.g. `https://ra-oncall.vercel.app` (fill in after step 5 if you don't know it yet) | no |
| `APP_TIMEZONE` | `America/Chicago` | no |
| `ANTHROPIC_API_KEY` | `sk-ant-…` (optional: the AI scores RAs' comments against each schedule right after you generate; without it comments get 0 points) | **yes** |
| `COMMENT_SCORER_MODEL` | optional; defaults to `claude-haiku-5-5` | no |

   Never add a `NEXT_PUBLIC_` prefix to the secret ones: anything with that
   prefix is sent to every browser.
5. Click **Deploy** and wait 2–3 minutes. Vercel shows your address
   (something like `ra-on-call-scheduler-xyz.vercel.app`). You can pick a
   nicer one under **Settings → Domains**, or use your own domain there.
6. If you didn't know the address in step 4: **Settings → Environment
   Variables** → set `APP_URL` → **Deployments → … → Redeploy**.

From now on, every push to `main` redeploys automatically.

## 3. Point Supabase at the live address

Supabase dashboard → **Authentication → URL Configuration** → set **Site URL**
to your Vercel address. (Sign-in uses codes, not links, so nothing else is
needed here.)

## 4. Make yourself admin on the live database

If you haven't already done it against this Supabase project (SETUP B5), run
on your laptop, with `apps/web/.env.local` pointing at the project:

```bash
npm run create-admin
```

## 5. Check it works

1. Open the Vercel address on your phone → sign in with the emailed code.
2. **Roster** → add one test address → sign in with it on another device.
3. Deactivate the test address → that device is signed out on its next page.
4. `https://<your-address>/api/health` should show `{"ok":true}`.

## 6. Keep the free database awake

Free Supabase projects may pause after about a week without activity (check
Supabase's current policy). The repo includes a weekly GitHub Action that
pings `/api/health`:

1. GitHub repository → **Settings → Secrets and variables → Actions →
   Variables → New repository variable**: name `APP_URL`, value your Vercel
   address (no trailing slash).
2. **Actions** tab → enable workflows if asked → *Keep Supabase awake* →
   **Run workflow** once to check it turns green.

If the project ever does pause, open the Supabase dashboard and click
**Restore**. Nothing is lost.

## 7. App emails

The Export tab's **invite**, **reminder** and **schedule is live** buttons use
the `SMTP_*` / `EMAIL_FROM` variables above, with the same Resend account as the
sign-in codes. Resend's free plan allows 100 emails/day, which is plenty. Fake
simulator RAs and sandbox terms never get email.

## Costs

Vercel Hobby, Supabase Free and Resend Free cost $0 (Vercel Hobby is for
non-commercial use, which fits a volunteer RA tool). You pay for the domain
(~$10/year) and, optionally, a few cents per term for AI comment parsing.

## Updating the database later

If a future change adds a file to `supabase/migrations/`, run that file in
the Supabase **SQL Editor** before (or right after) the new code deploys.
