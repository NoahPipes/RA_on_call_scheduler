# RA On-Call Shift Scheduler

A free, mobile-friendly web app where RAs submit night preferences and an admin
generates several fair on-call schedules, ranks them, and publishes one.
The full specification is in [`docs/specification.md`](docs/specification.md).

## Build status

| Phase | What | Status |
| --- | --- | --- |
| 1 | Engine package (`packages/engine`) | ✅ done |
| 2 | Simulator CLI (`packages/sim`) | ✅ done |
| 3 | Comment rules + re-rank (`packages/comments`) | ✅ done |
| 4 | Web app shell (`apps/web`): Next.js + Supabase login + roster | ✅ done |
| 5 | RA preference form + admin terms, settings, members | ✅ done |
| 6 | Admin generate + results | ✅ done |
| 7 | Simulator UI, exports, emails, RA schedule views | ✅ done |
| 8 | Deploy + pilot | next |

## Requirements

- Node.js 20 or newer (`node -v` to check). Install from <https://nodejs.org> (pick the "LTS" version).

## Web app

Follow [`docs/SETUP.md`](docs/SETUP.md) to create the Supabase project, then:

```bash
npm run create-admin -- --email you@umsystem.edu --first Noah --last Pipes
npm run dev          # http://localhost:3000
```

## Quick start (engine and simulator)

```bash
npm install          # once, from the repo root
npm test             # runs every package's tests
npm run typecheck    # TypeScript checks
npm run sample       # 16 RAs × 112 nights → prints 10+ valid schedules
npm run sim -- --ras 16 --weeks 16 --contention 0.6 --seed 42   # simulator report (~30 s)
npm run sim -- batch # 100 simulations → batch-results.csv (a few minutes)
```

See [`packages/sim/README.md`](packages/sim/README.md) for all simulator options and
[`packages/comments/README.md`](packages/comments/README.md) for getting an Anthropic API key.

`npm run sample` accepts options, e.g. `npm run sample -- --ras 15 --runs 2000 --seed 7`.

## Layout

```
packages/engine   Pure TypeScript scheduling engine (no web/database code)
packages/sim      Fake-RA simulator, terminal report, batch CSV
packages/comments Comment parsers: AI (server-only, needs ANTHROPIC_API_KEY) and no-AI
apps/web          Next.js web app (login, roster; more each phase)
supabase/         Database schema + Row Level Security (migrations), local config
docs/SETUP.md     Step-by-step setup for Supabase, email, and phone testing
docs/             Specification
```
