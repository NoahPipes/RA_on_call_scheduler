# RA On-Call Scheduler

A mobile-first web app that turns resident assistants' night preferences into a fair on-call schedule.

RAs sign in on their phones, mark the nights they want, the nights they could take, and the nights they can't, and add a comment in their own words. The admin presses **Generate**. A scheduling engine running in the browser searches thousands of complete schedules, Claude Haiku reads every comment against the best of them, and the admin compares the shortlist, makes any final edits and publishes one. RAs then see their nights and add them to their calendar.

Built for an RA team at the University of Missouri. Every name and number in the screenshots below comes from a fully simulated demo term that ships with the repository ([`npm run seed:demo`](#run-it-locally)).

**Stack:** TypeScript · Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Supabase (Postgres, Auth, Row Level Security) · Claude API · Vitest · Playwright · Vercel

---

## Screenshots

### For RAs (phone)

| Sign in with a one-time code | Mark top picks, backups and blackouts | See your nights and add them to a calendar |
| :---: | :---: | :---: |
| <img src="docs/screenshots/readme/phone-sign-in.png" width="250" alt="Sign-in page on a phone"> | <img src="docs/screenshots/readme/phone-preferences-calendar.png" width="250" alt="Preference calendar with top picks, backups, blackouts and break days"> | <img src="docs/screenshots/readme/phone-my-schedule.png" width="250" alt="An RA's published nights and the full schedule"> |

### For the admin

**Generating:** the engine runs in a Web Worker and reports live statistics while it searches.

![Generate page with live search statistics](docs/screenshots/readme/admin-generate-live.png)

**Results:** the shortlist ranked by base score plus AI comment points.

![Results table](docs/screenshots/readme/admin-results.png)

**What each RA got:** every shift coloured by how that RA marked the night.

![What each RA got](docs/screenshots/readme/admin-what-each-ra-got.png)

**Comparing two schedules:** nights that differ are highlighted, with the original RA in brackets.

![Comparing schedule 2 with schedule 1](docs/screenshots/readme/admin-compare.png)

**AI comment scoring:** for each comment, Claude Haiku gives a score, the RA's importance and a one-line reason.

![Comments scored by AI](docs/screenshots/readme/admin-ai-comments.png)

<details>
<summary>More: full schedule view and exports</summary>

![Schedule detail](docs/screenshots/readme/admin-schedule.png)
![Export page](docs/screenshots/readme/admin-export.png)

</details>

---

## What it does

**For RAs**
- Sign in with a 6-digit emailed code, or with a one-time access code from the admin, so no email is needed. Only people on the roster can sign in.
- Tap days on a month calendar to mark top picks, backups and blackouts. Live counters show the rules being met as you go.
- Finals-week nights (longer shift hours) and academic breaks are marked on the calendar.
- After publishing, see your nights and the full schedule, and download an `.ics` file. Each shift is a timed event, with the correct hours on finals-week nights and across daylight saving changes.

**For the admin**
- Roster management, terms built from an academic-calendar preset, per-night overrides (two-RA nights, locks and bans) and a submissions heatmap.
- One-click generation with live progress, a ranked shortlist, side-by-side comparison, editing by hand with instant re-validation, and publishing.
- Exports: CSV, a print/PDF view, a full-term `.ics` file and per-RA `.ics` files.
- A simulator that fills a term with realistic fake RAs, to test settings before a real term or to run a pilot with a few real RAs.

---

## How the scheduling works

The engine (`packages/engine`) is plain TypeScript with no web or database code. That keeps it testable and lets it run in a browser Web Worker, on the server, or from the command line.

1. **Pre-flight.** Before searching, check that a valid schedule can exist: enough RAs available on every night, blackouts that don't make the even-load rule impossible, and so on. Problems are reported in plain language.
2. **Construct.** Build a complete schedule with a randomized, most-constrained-first greedy pass. Nights with the fewest available RAs and the most-contested top picks go first, with limited backtracking.
3. **Improve.** Run simulated-annealing local search over swaps and moves to raise the score.
4. **Validate.** An independent validator, written separately from the builder, re-checks every hard rule: coverage, even shift counts, even weekend counts, minimum gap between shifts, blackouts, locks and bans.
5. **Keep a diverse pool.** A new schedule is kept only if it differs enough from better ones. This means the shortlist offers real alternatives rather than near-copies.
6. **Rank.** The shortlist is ranked by base score plus comment points.

The **base score** rewards granted top picks and backups. It penalises neutral nights, unfairness (the gap between the RAs with the most and fewest top picks), shifts too close together, and clumping. Every weight is a per-term setting.

Runs are deterministic for a given seed, so any result can be reproduced exactly.

### AI comment scoring

RAs write comments like *"I really need later shifts; my first month is packed with lab hours"* or *"I like having my shifts right after Isaiah's."* After generation, the server sends each shortlisted schedule to **Claude Haiku 5.5** (`packages/comments`), one schedule per request, ten at a time, with progress shown in the browser.

- **What the model sees.** Each RA's shifts are a string of 0s and 1s over the term's nights, lined up with rows for weekday, weekend, finals week and two-RA nights. Breaks and other major events are listed by night number. This compact view lets the model judge spread, timing in the semester and who is next to whom.
- **What it returns.** Structured output: for each comment, a 0–100 score for how well this schedule honours it, a 1–3 importance read from the wording, and a one-line reason.
- **What the code does with it.** Plain code validates and clamps every value and turns it into points on the same scale as the base score. The model never sees or sets the ranking itself.
- **Prompt injection.** Comments are passed as data, and the system prompt tells the model to ignore any instructions inside them.
- **Failure handling.** If the API key is missing or a call fails, that schedule simply gets zero comment points and a visible warning, and the admin can re-score.

---

## Security and privacy

- **Row Level Security on every table.** RAs can read and write only their own preferences and comments, and can see only the published schedule. Admin-only data is enforced in the database, not just hidden in the UI.
- **Secrets stay on the server.** The Supabase secret key and the Anthropic API key are only read in `server-only` modules, and are never sent to the browser.
- **Sign-in limits.** At most 5 code requests per email per hour and 5 wrong guesses per code. Codes are short-lived and can be used once. Access codes are stored only as HMAC hashes.
- **Sessions.** Sessions expire after 30 days. Removing someone from the roster signs them out on their next request.
- **Simulated RAs** use the reserved `.invalid` email domain and are banned from signing in, so they can never receive email or log in.

---

## Run it locally

Requirements: Node 20+, and Docker for the local Supabase.

```bash
npm install
npm run db:start                         # local Supabase in Docker
cp apps/web/.env.example apps/web/.env.local   # then paste the local keys printed by db:start
npm run create-admin                     # put yourself on the roster as admin
npm run seed:demo                        # load the simulated "Spring 2027 (demo)" term
npm run dev                              # http://localhost:3000
```

Sign-in codes go to the local email inbox at http://127.0.0.1:54324. To see the RA side, sign in as any demo RA, for example `maya.brooks@example.edu`.

Comment scoring needs an `ANTHROPIC_API_KEY` in `apps/web/.env.local`. Without one, the app works the same and comments get no points. The demo term already includes scores from a real run.

Full guides: [`docs/SETUP.md`](docs/SETUP.md) (Supabase, email, first admin), [`docs/DEPLOY.md`](docs/DEPLOY.md) (Vercel and a custom domain) and [`docs/PILOT.md`](docs/PILOT.md) (a practice term with real RAs). The original specification is in [`docs/specification.md`](docs/specification.md).

### Tests

```bash
npm test             # unit + property tests for every package; web integration tests also run when local Supabase is up
npm run typecheck
npm run sim -- --ras 16 --preset mizzou-spring-2027 --seed 42   # simulate a term in the terminal
```

The tests include property-based tests (fast-check) asserting that every schedule the engine returns passes the independent validator. There are also database tests for the Row Level Security policies, and Playwright browser scripts in `apps/web/e2e/`. CI runs the type check and the tests on every push.

---

## Repository layout

```
packages/engine     Scheduling engine: constraints, construction, annealing, validator, scoring (no dependencies)
packages/sim        Realistic fake-RA generator; terminal reports and batch experiments
packages/comments   Claude Haiku comment scorer (server-only), schedule-to-text renderer
apps/web            Next.js app: RA and admin UI, server actions, Web Worker, exports
supabase/           SQL migrations: tables, Row Level Security policies, helper functions
docs/               Setup, deploy and pilot guides; specification; screenshots
```
