# RA On-Call Shift Scheduler

A free, mobile-friendly web app where RAs submit night preferences and an admin
generates several fair on-call schedules, ranks them, and publishes one.
The full specification is in [`docs/specification.md`](docs/specification.md).

## Build status

| Phase | What | Status |
| --- | --- | --- |
| 1 | Engine package (`packages/engine`) | ✅ done |
| 2 | Simulator CLI (`packages/sim`) | next |
| 3 | Comment rules + re-rank | |
| 4 | Web app shell (Next.js + Supabase login + roster) | |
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
```

`npm run sample` accepts options, e.g. `npm run sample -- --ras 15 --runs 2000 --seed 7`.

## Layout

```
packages/engine   Pure TypeScript scheduling engine (no web/database code)
docs/             Specification
```
