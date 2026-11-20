# @ra/engine

The scheduling algorithm as a standalone TypeScript package. It has **no
runtime dependencies** and no web, DOM, database, or Node-specific code, so the
same code runs in the admin's browser (Web Worker) and from the command line.
Two guards enforce this: `src/` is type-checked with no DOM and no Node types
(`tsconfig.src.json`), and `test/purity.test.ts` scans for forbidden imports.

## API

```ts
import { generate, ScheduleGenerator, preflight, validate, scoreSchedule,
         buildNights, defaultTermSettings, toEngineSettings, withDefaults } from '@ra/engine';

const out = generate(input);          // all at once (tests, CLI)

const g = new ScheduleGenerator(input); // in slices (Web Worker: progress + cancel)
while (g.step(50)) postMessage(g.progress);
const result = g.result();
```

- `preflight(input)` – plain-English feasibility problems (spec §3).
- `validate(input, assignments)` – every broken hard rule; independent of how schedules are made (§10.1).
- `scoreSchedule(input, assignments)` – base score breakdown + per-RA stats (§5.4).

## Where the numbers live

Every default in the spec is a field in `src/settings.ts` (`DEFAULT_ENGINE_SETTINGS`,
`defaultTermSettings()`): weights, time budget (30 s), run count (5,000), top 5% /
min 10 shortlist, pool max 500, 10% diversity, backtrack depth 20, 2,000 moves
without improvement, min gap 2, RAs per night 1, Thu/Fri/Sat weekends, blackouts
10–20, 500-char comments, comment multiplier 6. Nothing else in the engine
hard-codes them; the web app will store `TermSettings` as `terms.settings` JSON.

## Pipeline (spec §5)

1. **Pre-flight** (`preflight.ts`).
2. **Quotas per run** (`quotas.ts`) – who carries the extra shift(s).
3. **Construct** (`construct.ts`) – hardest night first, ranked candidates, limited backtracking.
4. **Improve** (`improve.ts`) – swaps, weekend-safe swaps, 3-way chains, transfers; simulated annealing.
5. **Validate → score → pool** (`validator.ts`, `score.ts`, `pool.ts`).
6. **Rank + shortlist** (`generate.ts`) by base score, then **re-rank** the
   shortlist by base + comment score (`rules.ts`). Each schedule records its
   `baseRank`, per-rule results, and met / partly met / missed counts.

## Comment rules (`rules.ts`, spec §6)

- `scoreComments(input, assignments)`: Σ satisfaction (0–1) × strength × `commentMultiplier` (6).
- A rule is **met** at ≥ `ruleMetAt` (0.75), **missed** below `ruleMissedBelow` (0.25), else partly met. Both are weights.
- Weekday rules are measured against the shifts that *could* fall on those
  days: an RA who prefers Wednesdays but must work 3 weekend nights is fully
  satisfied when all their weeknights are Wednesdays.
- `spread_out` = closeness to perfectly evenly spaced positions across the term;
  `bunch_up` = 1 − that.
- `validateRule` turns anything invalid (unknown type, name not on the roster,
  dates outside the term) into `note_only`; `describeRule` gives the admin text.

## Design decisions (where the spec left room)

- **Weeknights are also split evenly** (⌊D/R⌋ or ⌈D/R⌉). This is exactly what
  "give extra weekday and extra weekend shifts to *different* RAs" works out to,
  and it guarantees the total and weekend rules can both hold. The validator
  still only enforces the spec's hard rules, so a manual edit that unbalances
  weeknights is allowed.
- **Who gets the extra shift:** pinned RAs first, then RAs whose admin locks
  require it, then RAs with more top picks of that kind, plus seeded random
  noise per run. Local search can also move an extra shift between RAs (a
  "transfer" move), so effectively the extra goes to whoever produces the best
  schedule — matching your answer to open question 5.
- **Top picks per RA** = ⌈T/R⌉ + `topPicksExtra` (default 0), so an RA who might
  get the extra shift has enough picks. Backups default to the same count.
- **Reproducibility:** every run's seed is derived from `settings.seed` + run
  number. A run that ends on `maxRuns` is reproducible exactly. If it ends on
  the time budget, `stats.runs` says how many runs happened; re-run with
  `maxRuns` set to that number (and a large time budget) to reproduce it.
- **Infeasible input** never throws: `feasibility.ok` is false, `problems` lists
  causes, and `schedules` is empty.

## Tests

`npm test` covers each score component, every validator rule, every pre-flight
check, the diversity pool, quota splitting, the RA-count × date-range edge-case
matrix (8/12/15/16/17/24 RAs × 10w/16w/16w+3d), 2-RA nights, excluded nights,
locks/forbids, fixed weekend quota, pins, determinism, Web-Worker-style
slicing, cancel/time budget, performance, and a fast-check property test
(150 random inputs: every output schedule passes the validator).
