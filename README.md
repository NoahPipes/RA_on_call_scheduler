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
| 4 | Web app shell (Next.js + Supabase login + roster) | next |
| 5 | RA preference form | |
| 6 | Admin generate + results | |
| 7 | Simulator UI, exports, emails | |
| 8 | Deploy + pilot | |

## Requirements

- Node.js 20 or newer (`node -v` to check). Install from <https://nodejs.org> (pick the "LTS" version).

## Quick start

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
docs/             Specification
```
