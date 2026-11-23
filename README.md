# RA On-Call Scheduler

A free, mobile-friendly web app where RAs submit night preferences and an admin
generates several fair on-call schedules, ranks them, and publishes one.
Login is an emailed 6-digit code; only emails on the admin's roster can sign in.
The full specification is in [`docs/specification.md`](docs/specification.md).

## Start here

1. [`docs/SETUP.md`](docs/SETUP.md): create the Supabase project, email domain, first admin, test on your phone.
2. [`docs/DEPLOY.md`](docs/DEPLOY.md): put it on the internet with Vercel (free).
3. [`docs/PILOT.md`](docs/PILOT.md): practice term with a few volunteers.

## Build status

| Phase | What | Status |
| --- | --- | --- |
| 1 | Engine package (`packages/engine`) | ✅ |
| 2 | Simulator CLI (`packages/sim`) | ✅ |
| 3 | Comment rules + re-rank (`packages/comments`) | ✅ |
| 4 | Web app shell: login restricted to the roster, roster page, database + RLS | ✅ |
| 5 | RA preference form; admin terms, settings, members | ✅ |
| 6 | Submissions heatmap, comments review, generate (Web Worker), results, compare, edit, publish | ✅ |
| 7 | Simulator page, CSV / print / .ics exports, emails, RA schedule views | ✅ |
| 8 | Deploy + pilot | ✅ code and guides; the deploy and pilot are steps for you |

## Academic calendar, finals week and double nights

On a term's **Settings** tab (or when creating a term, via *Start from an academic calendar*):

- **Breaks** (Thanksgiving/fall recess, spring recess): nights nobody is needed. They are skipped entirely: no shifts, no picks, no blackouts. RAs see them as gray "Break" days.
- **Finals weeks**: scheduled as usual, but flagged **F** for RAs with the longer shift hours (default 5pm–8am vs 8pm–8am; both are settings). The flag appears on the RA form and calendars, the RA's night list, the calendar (.ics) file, the print view and the "schedule is live" email.
- **Double-RA nights** (e.g. the first football game): add a date and a count; each slot is shared out like any other shift.
- **Mizzou 2026–2027 presets** (Fall 2026, Spring 2027) fill in the dates, break and finals week. Their break nights are a judgement call from the registrar's calendar; check them against when your halls close and reopen.

The simulator (page and `npm run sim -- --preset mizzou-fall-2026 --double-first-game`) uses the same settings. Results → *What each RA got* shows every RA's nights as top pick / backup / neutral / blacked out.

## Signing in without email, pilots, feedback

- **Access codes** (Roster page): a one-time code or link for any RA, valid for a few days, works once. They sign in with email + code, or by opening the link. No email is sent, so it doesn't use your email limits.
- **Pilot mode** (term → Members tab): a few real RAs plus fake RAs filling the rest, using the term's own calendar and pick counts.
- **Feedback**: a "Send feedback" link on every page; admins read it under Feedback.
- **Live statistics** while generating: the best score (base + comments, exactly what Results will rank first), schedules found, top-pick share, a best-score chart, and the spread of kept schedules.

## How it's used

**Admin:** Roster (add RAs) → Terms → New term → Settings (dates, rules, nights)
→ status *Collecting* → Export → *Send invites* → watch **Submissions** →
review **Comments** → status *Generating* → **Generate** → **Results** (open,
compare, edit) → **Publish** → Export → *Announce*.

**RA:** sign in with the emailed code → *Enter my preferences* (tap days on the
calendar, add a comment, Submit) → after publishing, *See the schedule* and
*Add to calendar*.

## Layout

```
packages/engine    Scheduling algorithm: pure TypeScript, no web/database code
packages/sim       Fake-RA simulator, terminal report, batch CSV
packages/comments  Comment parsers: AI (server-only) and no-AI
apps/web           Next.js app (deployed to Vercel)
supabase/          Database migrations (tables + Row Level Security), local config
docs/              Setup, deploy, pilot guides; spec; screenshots
```

## Developer commands

```bash
npm install
npm test                 # all packages (web integration tests run if local Supabase is up)
npm run typecheck
npm run dev              # web app on http://localhost:3000 (needs apps/web/.env.local)
npm run sim -- --ras 16 --weeks 16 --contention 0.6 --seed 42
npm run sim -- batch     # 100 simulations → batch-results.csv
npm run db:start         # local Supabase in Docker (optional; see SETUP.md)
```

Browser smoke tests (local Supabase + a running production build):
`node apps/web/e2e/smoke.cjs`, then `phase5.cjs`, `phase6.cjs`, `phase7.cjs`.

## Security

The Supabase secret key and the Anthropic key are only read in server code
(`server-only` modules); the build output is checked to contain neither.
Row Level Security limits RAs to their own preferences and comments, and to the
published schedule. Fake simulator RAs can never sign in or receive email.
