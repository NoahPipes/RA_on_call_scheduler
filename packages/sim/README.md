# @ra/sim

Fake-RA simulator (spec §10.2–10.3). Generates realistic fake RAs, runs the
engine, and prints a report. Everything except `src/cli.ts` is plain
TypeScript with no Node or DOM code, so the Phase 7 admin "Simulator" page can
reuse it in the browser.

## Single simulation

```bash
npm run sim -- --ras 16 --weeks 16 --contention 0.6 --seed 42
npm run sim -- --ras 15 --contention 0.9 --details          # per-RA table
npm run sim -- --ras 16 --ms 5000                            # 5-second budget instead of 30
npm run sim -- --save-input input.json --save-output out.json
npm run sim -- --preset mizzou-fall-2026 --double-first-game   # Mizzou calendar: break, finals week, a two-RA game night
npm run sim -- --help
```

By default the generator uses the term defaults (30 s / 5,000 runs), like the
real app.

## Batch mode

```bash
npm run sim -- batch                       # 100 simulations → batch-results.csv
npm run sim -- batch --ras-list 8,12,16,20,24 --contention-list 0,0.5,1 --seeds 3 --out grid.csv
```

Default grid: RA counts 8, 10, 12, 14, 16, 17, 18, 20, 22, 24 × contention
0/0.25/0.5/0.75/1 × 2 seeds = 100 simulations, 150 runs each, spread across
your CPU cores. It prints an RA-count × contention table and writes a CSV you
can open in Excel / Google Sheets.

## What the fake data looks like

- **Personas:** weekday regular, early bird, late finisher, buddy (picks the
  nights right after another fake RA's top picks), spreader, no preference.
- **Contention slider** (0–1) blends each RA's personal taste with one shared
  popularity profile.
- **Hot nights:** Halloween, the night before Thanksgiving break (or before
  the first excluded night), and 5 random "home football" Saturdays. Many RAs
  want them and many black them out.
- **Blackouts:** 10–20 per RA (the term settings), about half in 3–5 day blocks.
- **Comments** come from templates and carry the rules they're meant to
  express (as if the admin approved them). The report shows how many rules
  the chosen schedule fully met / partly met / missed, and whether the comment
  re-rank changed which schedule won.
- **`--parser none`** drops all rules (to compare); **`--parser llm`** parses the
  comment text with the AI parser and reports how many intended rules it
  recovered; **`--llm-comments`** has the AI rewrite each comment in natural
  wording first. Both AI options need `ANTHROPIC_API_KEY` (see
  `packages/comments/README.md`).
- Fake RAs use names from a fixed list (Aaron, Maya, Jordan, …) and
  `@sim.invalid` emails, a reserved domain that can never receive mail.

Every fake submission is checked with the same form rules RAs will face
(`checkSubmission` in the engine), and the tests require all of them to pass.
