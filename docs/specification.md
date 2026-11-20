# RA On-Call Shift Scheduler --- Specification

Nov 20, 2026 · \@Noah

## 1. Overview

A free, mobile-friendly web app where RAs submit night preferences and
an admin generates several fair on-call schedules, ranks them, and
publishes one. Login is an emailed 6-digit code; only emails on the
admin\'s roster can sign in.

**Goals**

-   Every night in the date range is covered by exactly one RA
    (configurable to more).

-   Shifts are split as evenly as possible; weekend nights are split as
    evenly as possible.

-   RAs get as many of their top picks as possible, then backups, and
    never a blackout day.

-   Free-text comments (\"I prefer Wednesdays\") break ties among the
    best schedules.

-   A built-in simulator generates fake RAs so the algorithm can be
    tested before real use.

**Non-goals (v1)**

-   Shift swapping after publishing (manual admin edit only).

-   Calendar sync, SMS, or push notifications.

-   Multiple halls or staff groups at once (one \"term\" at a time).

**The default case works out exactly.** 16 weeks = 112 nights. With 16
RAs, each RA gets 7 nights. There are 48 Thursday/Friday/Saturday
nights, so each RA gets exactly 3 weekend nights and 4 weeknights. With
other RA counts or date ranges the numbers will not divide evenly, so
section 3 defines the rounding rules.

**Glossary**

-   **Night:** one 12-hour on-call shift, identified by the date it
    starts.

-   **Weekend night:** a night starting Thursday, Friday, or Saturday
    (configurable set of weekdays).

-   **Term:** one scheduling period (date range + roster + settings).

-   **Top pick / backup / blackout:** the three kinds of day an RA marks
    (section 4).

## 2. Users, roles, and login

Two roles: **Admin** (you, plus any co-admin you promote) and **RA**.
Access is controlled entirely by the admin\'s roster.

  -----------------------------------------------------------------------
  Role        Can do
  ----------- -----------------------------------------------------------
  Admin       Create terms; set dates and rules; add/remove RAs; see all
              submissions; parse and approve comments; run the generator;
              compare schedules; edit and publish; export; run the
              simulator

  RA          Sign in; submit and edit own preferences until the
              deadline; see the published schedule and their own shifts
  -----------------------------------------------------------------------

**Login flow (email one-time code)**

1.  User enters their email on the sign-in page.

2.  Server checks the roster. If the email is not active on the roster,
    show the same generic message (\"If you\'re on the roster, a code is
    on its way\") and send nothing.

3.  If it is, email a 6-digit code valid for 10 minutes.

4.  User enters the code and gets a session that lasts 30 days on that
    device.

5.  Limit: 5 code requests per email per hour and 5 wrong guesses per
    code.

**Removing someone:** the admin toggles the RA to \"inactive\" (or
deletes them). This immediately ends their sessions and blocks new
codes. Their past submissions are kept unless the admin deletes them.

**Note on Mizzou email:** university mail filters sometimes delay or
quarantine automated messages. Test with a few real \@umsystem.edu /
\@missouri.edu addresses early, and tell RAs to check junk mail.

## 3. Scheduling rules

Hard rules can never be broken; a schedule that breaks one is thrown
out. Everything here is driven by term settings, so any RA count and any
date range work.

**Term settings (admin-editable)**

  -----------------------------------------------------------------------
  Setting             Default       Notes
  ------------------- ------------- -------------------------------------
  Start date / end    ---           Any range, not just whole weeks.
  date                              Nights are dated by start.

  Excluded nights     none          Breaks or nights the hall office
                                    covers.

  RAs per night       1             Can be overridden per night (e.g. 2
                                    on move-in weekend).

  Weekend weekdays    Thu, Fri, Sat Which start-days count as
                                    \"weekend\".

  Weekend nights per  auto          auto = even split; or a fixed number
  RA                                like 3.

  Minimum days        2             2 = no back-to-back (at least one
  between shifts                    night off).

  Top picks per RA    = shifts per  Admin can raise it (e.g. shifts + 2)
                      RA            for more flexibility.

  Backups per RA      = top picks   Same count as top picks, per your
                                    design.

  Blackout days       10--20        Min and max both set by admin.
  allowed                           

  Submission deadline ---           After this, RAs can view but not
                                    edit.
  -----------------------------------------------------------------------

**Hard rules**

1.  **Coverage:** every included night has exactly the required number
    of RAs.

2.  **Even load:** let T = total slots (nights × RAs per night) and R =
    active RAs. Each RA gets either ⌊T/R⌋ or ⌈T/R⌉ shifts. Exactly (T
    mod R) RAs get the extra one.

3.  **Even weekends:** let W = weekend slots. Each RA gets ⌊W/R⌋ or
    ⌈W/R⌉ weekend nights (auto mode), or exactly the fixed number if the
    admin set one.

4.  **No back-to-back:** no RA works two nights closer than the minimum
    gap.

5.  **Blackouts:** an RA is never placed on a blackout day.

6.  **Admin locks:** any night the admin pre-assigns (\"Noah must have
    Oct 31\") or forbids is respected.

**Who gets the extra shift when it doesn\'t divide evenly.** Prefer
giving extra weekday shifts and extra weekend shifts to *different* RAs.
Among candidates, prefer RAs who have more top picks still open. The
admin can also pin \"extra shift goes to X\" in settings.

**Pre-flight feasibility check (runs before generating).** Show a clear
error listing the cause if any of these fail:

-   Fixed weekend count × R ≠ W (e.g. 3 per RA with 15 RAs needs 45
    weekend nights, but there are 48).

-   A night where fewer RAs are available than required (too many
    blackouts on one date).

-   An RA whose non-blackout days can\'t fit their shift count with the
    minimum gap.

-   An RA with too few non-blackout weekend nights for their weekend
    quota.

-   Shifts per RA higher than the gap rule allows across the range.

## 4. RA preference inputs

Each RA submits one form per term: three kinds of marked days plus an
optional comment. Unmarked days are \"neutral\": allowed, but not
wanted.

  -------------------------------------------------------------------------
  Input       Count                           Meaning
  ----------- ------------------------------- -----------------------------
  Top picks   exactly P (default = their      Nights they most want
              shift count, e.g. 7)            

  Backups     exactly P                       Acceptable if top picks
                                              can\'t all be granted

  Blackouts   between admin min and max       Never schedule me
              (default 10--20)                

  Comment     optional, up to 500 characters  Free-text preferences
                                              (section 6)
  -------------------------------------------------------------------------

**Validation (enforced on submit)**

-   Counts must match exactly for top picks and backups; blackouts
    within the allowed range.

-   A day can only be one kind (top, backup, or blackout).

-   At least as many weekend nights among top picks as their weekend
    quota, and the same for backups. Otherwise the weekend rule forces
    them onto neutral days.

-   Warn, but allow, when top picks are back-to-back (\"you picked Oct 3
    and Oct 4; you can only get one\").

-   Only dates inside the term and not excluded.

**Comment box helper text:** \"Optional. Examples: *I prefer
Wednesdays*, *earlier in the semester is better*, *I\'d like my shifts
right after Aaron\'s*, *avoid the week of Oct 12 if possible*.\"
Comments can mention other RAs by first name; the form shows the roster
names as a hint.

**Editing:** RAs can save drafts and edit until the deadline. The admin
sees who has and hasn\'t submitted and can send a reminder email.

## 5. Algorithm

The generator runs your \"hardest nights first\" idea thousands of times
with randomness, improves each result with small swaps, and keeps a pool
of distinct valid schedules. It then ranks them by a preference score
plus a fairness check. Comments (section 6) re-rank only the top 5%.

### 5.1 Pipeline

1.  **Pre-flight check** (section 3). Stop with a readable error if
    infeasible.

2.  **Construct** a schedule with randomized most-constrained-first
    greedy (5.2).

3.  **Improve** it with local search (5.3).

4.  **Score** it (5.4) and add it to the pool if it is valid and
    different enough from schedules already kept (5.5).

5.  Repeat steps 2--4 until a time budget (default 30 s) or run count
    (default 5,000) is reached.

6.  **Rank** the pool by base score; take the top 5% (minimum 10
    schedules).

7.  **Re-rank** that shortlist by base score + comment score (section
    6).

8.  Show the admin the ranked list with a side-by-side comparison.

### 5.2 Construction: hardest nights first

Each unfilled night gets a difficulty score, recomputed after every
assignment:

-   Fewer RAs who marked it as a top pick = harder (your original idea).

-   Fewer RAs still eligible for it = harder (blackouts, gap rule,
    quotas used up).

-   Weekend nights get a small bump, since weekend quotas are tight.

-   Random noise breaks ties, so each run differs.

Take the hardest night. Among eligible RAs, pick by: top pick \> backup
\> neutral, then the RA with the fewest top picks granted so far
(fairness), then the RA with the fewest remaining options (scarcity),
then random. An RA is *eligible* only if assigning them keeps every hard
rule and doesn\'t make their remaining quota impossible.

If a night has no eligible RA, undo the last few assignments (limited
backtracking, depth 20). If that fails, discard the run and start a new
seed.

for run in 1..N:\
seed random\
schedule = empty\
while unfilled nights remain:\
night = argmax difficulty(night) + noise\
ra = best eligible RA for night (tie-break as above)\
if none: backtrack or abandon run\
assign(night, ra)\
schedule = improve(schedule)\
maybe_keep(schedule)

### 5.3 Improvement: local search

Repeat small moves and keep any that raise the score without breaking a
hard rule:

-   **Swap:** RA A\'s night X ↔ RA B\'s night Y (keeps both shift
    counts).

-   **Weekend-safe swap:** only swap weekend for weekend or weekday for
    weekday.

-   **Chain move:** A gives X to B, B gives Y to C, C gives Z to A
    (three-way rotation).

Use simulated annealing (occasionally accept a slightly worse move early
on) to escape dead ends. Stop after 2,000 moves without improvement.

### 5.4 Base score

  -----------------------------------------------------------------------
  Component          Default weight                    Notes
  ------------------ --------------------------------- ------------------
  Top pick granted   +10 each                          

  Backup granted     +4 each                           

  Neutral day        −2 each                           
  assigned                                             

  Fairness           −5 × (max − min top picks granted Stops one RA from
                     across RAs)                       getting everything
                                                       while another gets
                                                       nothing

  Tight spacing      −1 per pair of an RA\'s shifts    Soft; spreads
                     exactly 2 days apart              shifts out

  Clumping           −1 per RA with 3+ shifts in any   Soft
                     7-day window                      
  -----------------------------------------------------------------------

All weights are admin-editable on an \"Advanced\" panel and stored with
each run, so results are reproducible.

### 5.5 Keeping schedules distinct

Two schedules that differ by one swap aren\'t useful choices. Only keep
a new schedule if at least 10% of nights have a different RA than every
schedule already in the pool with a higher score. Keep at most 500 in
the pool.

### 5.6 Where it runs

Write the algorithm as a standalone TypeScript package with no web or
database code. The web app runs it in a **Web Worker** in the admin\'s
browser (free, no server limits, progress bar, cancel button). The same
package runs from the command line for the simulator (section 10). Every
run records its seed and settings so it can be re-run exactly.

### 5.7 Optional: exact-solver check

For testing only, model the problem as an integer program (variables
x\[ra\]\[night\] ∈ {0,1}) and solve with an open-source solver (e.g.
OR-Tools CP-SAT in a Python script). Compare its best score with the
heuristic\'s to measure how close the heuristic gets. Not needed in the
app itself.

## 6. Natural-language comments

Each comment is turned into structured rules once, the admin approves
them, and then plain code scores every shortlisted schedule against
them. An AI model never ranks schedules directly. That would be slow,
cost more, and give different answers each run.

### 6.1 Rule vocabulary

  ---------------------------------------------------------------------------
  Rule type        Parameters    Example comment    How it\'s scored (0 to 1)
  ---------------- ------------- ------------------ -------------------------
  prefer_weekday   weekday(s)    \"I prefer         Share of my shifts on
                                 Wednesdays\"       those weekdays

  avoid_weekday    weekday(s)    \"No Mondays if    1 − share on those
                                 possible\"         weekdays

  prefer_period    early /       \"Earlier in the   Share of my shifts in
                   middle /      semester\"         that third (or range)
                   late, or date                    
                   range                            

  avoid_period     date range    \"Avoid the week   1 − share in that range
                                 of Oct 12\"        

  after_ra         other RA,     \"Right after      Share of my shifts that
                   within N      Aaron\'s shifts\"  come within N nights
                   nights                           after one of Aaron\'s
                   (default 1)                      

  before_ra        other RA,     \"Before Maya\'s\" Same, reversed
                   within N                         
                   nights                           

  apart_from_ra    other RA, at  \"Not right next   Share of my shifts at
                   least N       to Jordan\"        least N nights from
                   nights                           theirs

  spread_out       ---           \"Spread mine      Evenness of gaps between
                                 out\"              my shifts

  bunch_up         ---           \"Get them done in Inverse of the above
                                 a cluster\"        

  note_only        text          Anything that      Not scored; shown to
                                 doesn\'t fit       admin
  ---------------------------------------------------------------------------

Each rule also gets a **strength**: weak (1), medium (2), strong (3),
based on wording (\"if possible\" = weak, \"really need\" = strong).

### 6.2 Parsing

1.  When an RA submits, the server sends their comment, the roster\'s
    first names, and the term dates to an LLM with a fixed prompt asking
    for JSON matching the rule vocabulary.

2.  The server validates the JSON (known rule types, real RA names,
    dates inside the term). Anything invalid becomes note_only.

3.  The admin\'s **Comments** page shows each comment beside its parsed
    rules. The admin can edit, delete, or add rules with dropdowns, then
    mark it approved.

4.  Only approved rules are used in scoring.

**Cost and a no-AI fallback.** An LLM API isn\'t free, but parsing about
16 short comments a term costs a few cents. Make it optional: if no API
key is set, the Comments page opens with empty rules and the admin
builds them with the same dropdowns.

### 6.3 Comment score

For each schedule in the top-5% shortlist: comment score = Σ over all
approved rules of (satisfaction 0--1) × strength × 6 points. Final rank
= base score + comment score. The 6-point multiplier is admin-editable;
it\'s set so a strong preference is worth a bit less than one top pick,
keeping day picks as the main signal.

The comparison view shows, per RA, which rules were met (green), partly
met (amber), or missed (red).

## 7. Screens and features

Design for a phone first (about 375 px wide), then expand to a
two-column layout on laptops. Every action has to work with one thumb.

### 7.1 RA screens

  -----------------------------------------------------------------------
  Screen              Contents
  ------------------- ---------------------------------------------------
  Sign in             Email field → 6-digit code field. Nothing else.

  My preferences      Month-by-month calendar. A mode switch at the top
                      (Top pick / Backup / Blackout / Clear); tap a day
                      to mark it. Sticky counters: \"Top 5/7 · Backup 7/7
                      · Blackout 12 (10--20) · Weekend tops 3/3\".
                      Weekend nights shaded. Comment box below. Save
                      draft + Submit.

  My schedule         After publishing: list of my nights with weekday,
                      marked as top/backup/neutral, plus an \"Add to
                      calendar\" .ics download.

  Full schedule       The published calendar for everyone, with a filter
                      by RA.
  -----------------------------------------------------------------------

**Calendar on phone:** one month at a time with swipe or arrows. Days
are at least 44 px tap targets. Colors: top = green, backup = blue,
blackout = gray with strikethrough. Also show a letter (T/B/X) so it
doesn\'t rely on color alone.

### 7.2 Admin screens

  -----------------------------------------------------------------------
  Screen              Contents
  ------------------- ---------------------------------------------------
  Terms               List of terms; create or duplicate one.

  Term settings       All settings from section 3, plus excluded nights
                      and per-night overrides on a calendar.

  Roster              Add RAs (name + email; paste a list); set
                      active/inactive; delete; promote to admin; send
                      invite or reminder emails.

  Submissions         Who has submitted; a heatmap calendar of how many
                      RAs chose each night as top / backup / blackout
                      (helps spot problem nights early).

  Comments            Each comment beside its parsed rules; edit and
                      approve (section 6).

  Generate            Pre-flight results; run button; progress bar; time
                      budget; advanced weights.

  Results             Ranked shortlist. Each row: rank, total score, top
                      picks granted (total and fewest for any RA),
                      backups, neutrals, comment rules met. Tap to open.

  Schedule detail     Calendar view + per-RA table (shifts, tops,
                      backups, neutrals, weekends, rules met). Compare
                      any two schedules side by side with differences
                      highlighted. Manual edit with live rule checking.
                      Publish button.

  Simulator           Section 10.

  Export              CSV, printable PDF/print view, and .ics per RA.
  -----------------------------------------------------------------------

### 7.3 Notifications (email only)

-   Invite: \"You\'ve been added to the on-call scheduler for \[term\];
    submit by \[deadline\].\"

-   Reminder: sent by admin to everyone who hasn\'t submitted.

-   Published: \"The schedule is live; your nights are ...\"

Keep total email volume low: 16 RAs × a handful of emails per term is
well under free email limits (section 8).

## 8. Tech stack and free hosting

Recommended: **Next.js + Supabase + Vercel + a free SMTP sender**, all
on free tiers. The heavy computing runs in the admin\'s browser, so
server limits don\'t matter.

  --------------------------------------------------------------------------
  Layer        Choice                  Why
  ------------ ----------------------- -------------------------------------
  Frontend +   Next.js (React,         One codebase; responsive styling is
  API routes   TypeScript), Tailwind   easy; Claude Code knows it well
               CSS                     

  Hosting      Vercel Hobby (free)     Deploys from GitHub on every push.
                                       Alternative: Cloudflare Pages.

  Database     Supabase Postgres (free Row Level Security lets RAs
               tier)                   read/write only their own rows

  Login        Supabase Auth, email    Built in. Call signInWithOtp with
               one-time code           shouldCreateUser: false so only
                                       roster emails can sign in.

  Email        Custom SMTP plugged     Required: Supabase\'s built-in sender
  sending      into Supabase (see      is for testing only
               below)                  

  Scheduling   Plain TypeScript        No server time limits; same code runs
  engine       package, run in a Web   in Node for the simulator
               Worker                  

  Comment      Anthropic API (or any   Key stays on the server; a few cents
  parsing      LLM API) from one       per term
  (optional)   server route            

  Code         GitHub repo             Vercel deploys from it
  --------------------------------------------------------------------------

**Email is the one catch.** Supabase\'s built-in sender is capped at 2
emails per hour for the whole project ([Supabase
docs](https://supabase.com/docs/guides/auth/rate-limits)), which can\'t
log in 16 people. With custom SMTP the limit rises to 30 per hour by
default and can be raised further ([Supabase production
checklist](https://supabase.com/docs/guides/platform/going-into-prod)).
Two free options:

-   **Resend free plan:** 100 emails/day, 3,000/month ([Resend
    limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits)).
    Needs a domain you own (about \$10/year) so mail comes from your own
    address and lands reliably.

-   **A dedicated Gmail account with an app password** as SMTP: no
    domain needed. Fine at this volume, but verify Gmail\'s current
    sending limits and expect more junk-folder risk.

**Roster ↔ login link:** adding an RA on the Roster page creates their
Supabase Auth user through a server route (service-role key, never sent
to the browser). Deactivating them bans that auth user and signs them
out everywhere.

**Things to verify before relying on free tiers:** Supabase free
projects may pause after a period of inactivity (check the current
policy; a weekly scheduled ping or just opening the app avoids it).
Vercel Hobby is for non-commercial use, which fits a volunteer RA tool.

## 9. Data model

Eight Postgres tables. RAs can read and write only their own preferences
and comments rows, and read published schedules; admins can do
everything (enforce with Row Level Security).

  -----------------------------------------------------------------------
  Table               Key columns
  ------------------- ---------------------------------------------------
  users               id (= Supabase auth id), email (unique),
                      first_name, last_name, role (admin / ra), active
                      (bool), created_at

  terms               id, name, start_date, end_date, settings (JSON:
                      every setting from section 3 + score weights),
                      submission_deadline, status (draft / collecting /
                      generating / published)

  term_members        term_id, user_id, is_participating (lets you leave
                      someone off one term without deleting them)

  night_overrides     term_id, date, required_count (0 = excluded),
                      locked_user_id (nullable), forbidden_user_ids
                      (array)

  preferences         term_id, user_id, date, kind (top / backup /
                      blackout), unique (term_id, user_id, date)

  comments            term_id, user_id, text, parsed_rules (JSON),
                      approved (bool), parsed_at

  runs                id, term_id, seed, settings_snapshot (JSON),
                      started_at, duration_ms, schedules_found,
                      feasibility_report (JSON)

  schedules           id, run_id, rank, base_score, comment_score,
                      assignments (JSON: date → \[user_id\]),
                      per_ra_stats (JSON), is_published (bool)
  -----------------------------------------------------------------------

Storing assignments as JSON keeps things simple at this size (112 nights
× 16 RAs). Only one schedule per term may have is_published = true.

**Engine input/output (the contract between the app and the algorithm
package)**

type EngineInput = {\
nights: { date: string; required: number; isWeekend: boolean;\
lockedRaIds: string\[\]; forbiddenRaIds: string\[\] }\[\];\
ras: { id: string; name: string; top: string\[\]; backup: string\[\];\
blackout: string\[\]; rules: Rule\[\] }\[\];\
settings: { minGapDays: number; weekendQuota: \'auto\' \| number;\
weights: Weights; timeBudgetMs: number; maxRuns: number;\
shortlistPct: number; seed: number };\
};\
\
type EngineOutput = {\
feasibility: { ok: boolean; problems: string\[\] };\
schedules: { assignments: Record\<string, string\[\]\>;\
baseScore: number; commentScore: number;\
perRa: Record\<string, RaStats\> }\[\];\
stats: { runs: number; failedRuns: number; durationMs: number };\
};

## 10. Testing and simulation

Three layers: a strict validator that checks any schedule, automated
tests, and a simulator that creates realistic fake RAs. The simulator is
available both in the admin UI and as a command-line script.

### 10.1 Validator

A separate function validate(input, schedule) that knows nothing about
how schedules are made. It returns a list of every broken hard rule.
Every generated schedule passes through it before being kept, and every
test uses it. Manual admin edits use it for live warnings.

### 10.2 Simulator (fake RA generator)

Inputs: number of RAs, date range, seed, and a **contention** slider (0
= everyone wants different nights, 1 = everyone fights over the same
nights).

Each fake RA gets a random persona that shapes their picks:

  -----------------------------------------------------------------------
  Persona        Top-pick pattern           Typical comment
  -------------- -------------------------- -----------------------------
  Weekday        Mostly one or two weekdays \"I prefer Wednesdays\"
  regular                                   

  Early bird     Mostly the first third of  \"Earlier in the semester
                 the term                   works best\"

  Late finisher  Mostly the last third      \"Later is better, I have a
                                            heavy start\"

  Buddy          Nights right after another \"I like having my shifts
                 fake RA\'s top picks       after Aaron\'s\"

  Spreader       Evenly spaced              \"Please spread mine out\"

  No preference  Random                     (none)
  -----------------------------------------------------------------------

Realistic noise: a few \"hot\" nights that many RAs want and many black
out (home football games, Halloween, the night before break). Blackouts
come partly in blocks of 3--5 days (trips, exam weeks). Fake RAs get
names from a fixed list, so \"after Aaron\'s\" comments point at real
fake RAs.

Comments come from templates by default (free, predictable). An optional
mode asks the LLM to write varied free-form comments, which also tests
the parser.

### 10.3 Report

Each simulation run shows:

-   Feasible? If not, which pre-flight check failed.

-   Top picks granted: total %, average per RA, and the minimum for any
    single RA.

-   Backups granted %, neutral assignments %.

-   Comment rules: % fully met, partly met, missed.

-   Runtime, number of runs, failed runs, and how different the
    shortlisted schedules are from each other.

-   A batch mode: run 100 simulations across RA counts and contention
    levels and output a CSV table, to spot where the algorithm
    struggles.

### 10.4 Automated tests

-   [ ] Unit tests for each scoring component and each comment rule
    type.

-   [ ] Property-based tests (e.g. fast-check): for random valid inputs,
    every output schedule passes the validator.

-   [ ] Edge cases: 8, 12, 15, 16, 17, and 24 RAs; 10-week, 16-week, and
    16-weeks-plus-3-days ranges; 2 RAs per night on some nights;
    excluded nights; admin locks.

-   [ ] Infeasible cases give the right human-readable error (e.g. fixed
    3 weekends with 15 RAs).

-   [ ] Same seed + same input = identical output.

-   [ ] Performance: 16 RAs × 112 nights finds 10+ distinct valid
    schedules in under 30 s on a mid-range phone browser.

-   [ ] Optional benchmark: heuristic best score within 3% of the exact
    solver\'s (section 5.7).

### 10.5 Pilot before real use

Run one practice term with 3--4 RA volunteers using real phones and real
university emails. Confirm codes arrive, the calendar is easy to use,
and the published schedule looks fair to them.

## 11. Build phases (for Claude Code)

Build the engine and simulator first, with no web app, so you can check
that the algorithm works before building anything else. Each phase ends
with something you can run and check.

1.  **Engine package.** Monorepo with packages/engine (TypeScript, no
    dependencies on web code). Implement types (section 9), pre-flight
    check, validator, construction, local search, base score,
    pool/diversity. Unit and property tests.

    -   Done when: npm test passes and a 16 × 112 sample input returns
        10+ valid schedules.

2.  **Simulator CLI.** packages/sim: fake RA generator with personas and
    templated comments, a report printed to the terminal, and batch mode
    to CSV.

    -   Done when: npm run sim \-- \--ras 16 \--weeks 16 \--contention
        0.6 \--seed 42 prints a report, and batch mode runs across RA
        counts 8--24.

3.  **Comment rules.** Rule types, scoring, the top-5% re-rank. A parser
    module with an LLM implementation and a \"none\" implementation.

    -   Done when: simulated comments shift rankings in the expected
        direction.

4.  **Web app shell.** apps/web with Next.js, Tailwind, Supabase
    (schema + Row Level Security as a migration), email-code login
    restricted to the roster, roster page.

    -   Done when: you can add yourself and a test email, sign in with a
        code on your phone, and a removed user can\'t.

5.  **RA preference form.** Mobile calendar, counters, validation,
    comment box, drafts, deadline lock.

6.  **Admin generate + results.** Submissions heatmap, Comments review
    page, Web Worker run with progress, results list, schedule detail,
    side-by-side compare, manual edit, publish.

7.  **Simulator in the UI, exports, emails.** Simulator page that fills
    a sandbox term with fake RAs; CSV / print / .ics export; invite,
    reminder, and published emails.

8.  **Deploy + pilot.** Vercel + Supabase production setup, custom SMTP,
    a README with setup steps, then the pilot in 10.5.

**Instructions to paste with this spec:**

> Build this in the phase order above. Stop after each phase, show me
> how to run it, and wait for my go-ahead. Keep the engine package free
> of web and database code. Write tests alongside code. Put every number
> marked as a default into the term settings, not hard-coded. Never put
> the Supabase service-role key or LLM API key in browser code. Explain
> any setup I have to do by hand (Supabase project, SMTP, Vercel) step
> by step, since I\'m not an expert.

## 12. Open questions

Decide these before handing the spec to Claude Code; each has a
suggested default in brackets.

-   [ ] Should top picks be ranked (1st choice, 2nd...) or just a set?
    \[Set, for v1\]

    -   Just a set.

-   [ ] Is the weekend rule exactly 3, or \"as even as possible\" when
    RA counts change? \[Exact 3 when it divides evenly, otherwise auto\]

    -   As even as possible actually.

-   [ ] Do Sunday nights before a holiday Monday count as weekend? \[No;
    admin can mark any night as weekend manually\]

    -   No, Sundays nights aren't considered weekends.

-   [ ] Should RAs see the submissions heatmap (how popular each night
    is) before they submit? \[No; it encourages gaming\]

    -   No.

-   [ ] Who gets the extra shift when it doesn\'t divide evenly: random,
    rotating across terms, or volunteers? \[Random with a seed, shown to
    admin\]

    -   Random or perhaps whoever got the best schedule.

-   [ ] Can RAs see the comments others wrote, especially ones naming
    them (\"after Aaron\'s\")? \[No, admin only\]

-   [ ] Is an LLM API key worth a few cents per term, or start with the
    manual rule builder? \[Start manual, add the LLM in phase 3 if
    wanted\]

    -   The LLM API key is worth it.

-   [ ] Own a domain for email (about \$10/year) or use a Gmail sender?
    \[Domain, for deliverability\]

    -   Owning an email domain.

-   [ ] Does Residential Life need to approve a tool that stores RA
    emails and availability? \[Ask your hall director before the pilot\]

    -   Nope.

-   [ ] After publishing, allow RA-to-RA swap requests with admin
    approval? \[v2\]

    -   Sure.
