# Setup guide

This walks you through everything you do **by hand**: creating the Supabase
project, connecting the app to it, making yourself the first admin, and
testing sign-in on your phone. Putting it on the internet with Vercel is in
[`DEPLOY.md`](DEPLOY.md).

> Supabase sometimes renames menu items. If a label below doesn't match
> exactly, look for the closest one in the same section; the settings
> themselves don't change.

**Time:** about 30–45 minutes, plus waiting for DNS if you set up your email
domain (Part C).

---

## Part A: Before you start

You need:

1. **Node.js 20 or newer.** Check with `node -v` in a terminal. If it's missing or
   older, install the "LTS" version from <https://nodejs.org>.
2. **The code on your computer.** If you haven't already:

```bash
git clone https://github.com/NoahPipes/RA_on_call_scheduler.git
```

```bash
cd RA_on_call_scheduler
```

```bash
npm install
```

---

## Part B: Create the Supabase project (free)

### B1. Make the project

1. Go to <https://supabase.com> and click **Start your project**. Sign in with GitHub.
2. Click **New project**.
   - **Name:** `ra-oncall`
   - **Database password:** click *Generate*, then save it in your password
     manager. (The app doesn't need it, but you may later.)
   - **Region:** the one closest to Missouri (a US Central/East option).
   - **Plan:** Free.
3. Click **Create new project** and wait ~2 minutes until it says it's ready.

### B2. Create the tables and security rules

The database setup is in `supabase/migrations/`. There are **three files**; run them **in order**, once each:

1. `20261120000000_init.sql` (tables + security rules)
2. `20261121000000_submissions.sql` (submit/draft status, simulator support)
3. `20261123000000_grant_api_roles.sql` (table permissions that newer Supabase projects no longer add automatically)

For each file:

1. In the Supabase dashboard, open **SQL Editor** (left sidebar) → **New query**.
2. Open the file from the repo in any text editor, select everything, copy, and
   paste it into the SQL Editor.
3. Click **Run**. You should see *"Success. No rows returned."*

Check: **Table Editor** should list `users`, `terms`, `term_members`,
`night_overrides`, `preferences`, `comments`, `runs`, `schedules`, `otp_requests`.

> If a future update adds another file to `supabase/migrations/`, run just the
> new file the same way. Running a file twice gives "already exists" errors;
> that's harmless and just means it was already done.

### B3. Sign-in settings

All under **Authentication** in the left sidebar.

1. **Sign In / Providers**
   - Turn **off** *"Allow new users to sign up"*. (Only you add people, from the
     Roster page. The app also checks the roster, so this is a second lock.)
   - Make sure **Email** is enabled. Open it and set:
     - *Email OTP Expiration*: **600** seconds (10 minutes)
     - *Email OTP Length*: **6**
   - Save.
2. **Emails → Templates → Magic Link** (this is the email that carries the code)
   - **Subject:** `Your RA on-call sign-in code`
   - **Body:** paste the contents of `supabase/templates/sign-in-code.html`.
     The important part is `{{ .Token }}`, which becomes the 6-digit code.
     Without it, people get a link instead of a code.
   - Save.
3. **URL Configuration:** set *Site URL* to `http://localhost:3000` for now.
   (Phase 8 changes it to your Vercel address.)

### B4. Copy the keys into the app

1. Open **Project Settings** (gear icon) → **API Keys**. You need three values:
   - **Project URL**: looks like `https://abcdefgh.supabase.co` (shown on the
     project's home page or under *Data API*).
   - **Publishable key**: starts with `sb_publishable_`. This one is public.
   - **Secret key**: starts with `sb_secret_`; click to reveal. **Treat it like
     a password.** It can read and change everything.
   - If you only see the older *anon* and *service_role* keys, those work too:
     use *anon* as the publishable key and *service_role* as the secret key.
2. In the repo, copy `apps/web/.env.example` to a new file `apps/web/.env.local`
   and fill it in:

```
NEXT_PUBLIC_SUPABASE_URL=https://abcdefgh.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
```

`.env.local` is ignored by git, so it can't be committed by accident. Never
put the secret key in a variable whose name starts with `NEXT_PUBLIC_`: those
are sent to browsers. (The app refuses to start if you do.)

### B5. Make yourself the first admin

From the repo folder, run:

```bash
npm run create-admin
```

It asks for your email, first name and last name; type each and press Enter.
(Use the email you'll sign in with.) You should see
*"✓ … is now an active admin."* It's safe to run again.

Before adding you, it checks your settings and database and tells you exactly
what's wrong if something isn't set up:

| Message | What to do |
| --- | --- |
| *Couldn't find …/apps/web/.env.local* | Step B4. The file must be in `apps/web/` and named exactly `.env.local`. On Windows, turn on *View → File name extensions* in Explorer to make sure it isn't `.env.local.txt`. |
| *… is missing in apps/web/.env.local* | Fill in that line (no spaces around `=`). |
| *Supabase rejected SUPABASE_SECRET_KEY* or *contains the publishable key* | Copy the **Secret** key (`sb_secret_…`) again. |
| *Couldn't reach …* | Check the Project URL; check the project isn't paused in the dashboard. |
| *The database tables are missing* / *second database file has not been run* | Step B2. |
| *Node.js … is too old* | Install the LTS version from nodejs.org and open a new terminal. |
| `'tsx' is not recognized` / `Cannot find module` | Run `npm install` in the repo folder first. |

**No-terminal alternative** (if the command still won't work):

1. Supabase dashboard → **Authentication → Users → Add user → Create new user**.
   Enter your email and any password (it's never used), tick **Auto Confirm
   User**, and click **Create user**.
2. **SQL Editor → New query**, paste this with *your* email and name, and click **Run**:

```sql
insert into public.users (id, email, first_name, last_name, role)
select id, lower(email), 'Noah', 'Pipes', 'admin'
from auth.users where lower(email) = lower('your.name@umsystem.edu');
```

   It should say *"Success. 1 row affected"*. (If it says 0 rows, the email
   doesn't match the user you created in step 1.)

### If sign-in says "a code is on its way" but no email arrives

That message is shown to everyone on purpose, so it can't tell you what went
wrong. Check the server log instead (Vercel → your project → **Logs**, or run
the app locally and watch the terminal). The app now writes a clear line:

| Log line | Meaning and fix |
| --- | --- |
| `roster lookup failed (42501 …)` / `permission denied for table users` | Run the third database file (`20261123000000_grant_api_roles.sql`). If you already did, check `SUPABASE_SECRET_KEY` is the **Secret** key (`sb_secret_…`), update it in Vercel, and **redeploy** (changes only apply to new deployments). |
| `roster lookup failed (PGRST205 …)` | The database files in `supabase/migrations/` weren't run. |
| `sign-in code NOT sent: 429 over_email_send_rate_limit` | Too many emails recently; wait a few minutes. |
| `sign-in code NOT sent: … SMTP …` | Supabase can't send through your email provider: recheck Authentication → Emails → SMTP Settings and that the sending domain shows **Verified** in Resend. |
| no log line at all | The email isn't on the roster, or is inactive. Check the Roster page. |

### B6. Run it and sign in

```bash
npm run dev
```

Open <http://localhost:3000>, enter your email, and type in the code from the
email. Then open **Roster** and add a second address you can check (a personal
Gmail is fine for testing).

> **Email limit before Part C:** Supabase's built-in email sender allows only
> about **2 emails per hour for the whole project**. That's enough for one
> or two test sign-ins. If codes stop arriving, wait an hour or do Part C.

---

## Part C: Your own email sender (needed before real use)

You chose to own a domain, which gives the best delivery to university inboxes.
We'll use **Resend** (free: 100 emails/day).

### C1. Get a domain (~$10/year)

Buy one from any registrar (Cloudflare Registrar, Porkbun, and Namecheap are
all fine), e.g. `mizzou-ra-oncall.com`. You'll be editing its **DNS** settings
in the next step, so stay logged in there.

### C2. Connect the domain to Resend

1. Sign up at <https://resend.com>.
2. **Domains → Add Domain.** Enter a subdomain such as `mail.yourdomain.com`.
   (Resend recommends a subdomain so your main domain's reputation is separate.)
3. Resend shows several **DNS records** (TXT and MX). In your registrar's DNS
   page, add each one exactly as shown: type, name, value.
4. Back in Resend, click **Verify**. This can take a few minutes to a few
   hours. Wait until the domain shows **Verified**.

### C3. Create a sending key

**API Keys → Create API Key**, name `supabase-smtp`, permission **Sending
access**. Copy the key (starts with `re_`); it's shown once.

### C4. Point Supabase at Resend

Supabase dashboard → **Authentication → Emails → SMTP Settings** → turn on
**Enable Custom SMTP**:

| Field | Value |
| --- | --- |
| Sender email | `oncall@mail.yourdomain.com` |
| Sender name | `RA On-Call` |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | your `re_...` key |

Save. Then check **Authentication → Rate Limits**: *emails per hour* should
now allow at least **30** (raise it to 60 if you like). The app separately
limits each person to 5 code requests per hour.

### C5. Test with university addresses

Mizzou mail filters sometimes delay or quarantine automated mail. Sign in
with a couple of real `@umsystem.edu` / `@missouri.edu` addresses early. If a
code doesn't arrive within a minute or two, check junk/quarantine. If they're
consistently blocked, ask campus IT to allow your sending domain.

---

## Part D: Sign in on your phone

Your phone and laptop must be on the **same Wi-Fi**. (Campus Wi-Fi often
blocks phone-to-laptop connections. If it doesn't work, use your phone's
hotspot for the laptop, or wait for Phase 8 when the app is on the internet.)

1. On the laptop, build and start the app (the production build works best
   from other devices):

```bash
npm run build -w @ra/web
```

```bash
npm run start -w @ra/web
```

2. Find the laptop's local IP address:
   - **Mac:** System Settings → Wi-Fi → *Details…* next to your network → IP address.
   - **Windows:** run `ipconfig` and look for *IPv4 Address*.
3. On the phone, open `http://<that-ip>:3000` (e.g. `http://192.168.1.23:3000`)
   and sign in with the code.

### Check "a removed user can't sign in"

1. Sign in on the phone as your test address.
2. On the laptop, **Roster → Deactivate** that person.
3. On the phone, open any page: you're sent to sign-in with *"no longer active"*.
4. Ask for a code again: the page says the usual message, but **no email
   arrives**.
5. **Reactivate** restores access; **Delete** removes the person and their
   submissions (Deactivate keeps their submissions).

That's the Phase 4 "done when". 🎉

---

## For developers: a local Supabase with Docker (optional)

Everything above uses the cloud project. For offline development and the
automated integration tests you can run Supabase locally (needs Docker Desktop):

```bash
npm run db:start
```

That prints local keys; put them in `apps/web/.env.local`. Emails don't go
out; they're captured at <http://127.0.0.1:54324> (Mailpit). Other commands:
`npm run db:reset` (rebuild the database from the migrations), `npm run db:stop`,
`npm run db:types -w @ra/web` (regenerate TypeScript types after changing the
schema). With local Supabase running, `npm test` also runs the integration
tests (real code emails, rate limits, deactivation, every security rule).
