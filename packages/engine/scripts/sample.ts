/**
 * Phase 1 check: 16 RAs × 112 nights → print how many valid, distinct
 * schedules the engine finds.  Usage: npm run sample [-- --runs 500 --seed 1]
 */
import { generate, validate } from '../src/index.js';
import { makeInput } from '../test/fixtures.js';

const arg = (name: string, dflt: number) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : dflt;
};

const input = makeInput({
  ras: arg('ras', 16),
  weeks: arg('weeks', 16),
  seed: arg('data-seed', 7),
  settings: { maxRuns: arg('runs', 500), timeBudgetMs: arg('ms', 30_000), seed: arg('seed', 1) },
});
const out = generate(input);
console.log(`Nights: ${input.nights.length}  RAs: ${input.ras.length}`);
console.log(`Feasible: ${out.feasibility.ok}`);
out.feasibility.problems.forEach((p) => console.log(`  ✗ ${p}`));
out.feasibility.warnings.forEach((p) => console.log(`  ! ${p}`));
const s = out.stats;
console.log(
  `Runs: ${s.runs} (failed ${s.failedRuns})  time: ${(s.durationMs / 1000).toFixed(1)}s  pool: ${s.poolSize}  ` +
    `shortlist: ${out.schedules.length}  diversity: ${(s.shortlistDiversity * 100).toFixed(0)}% of nights differ`,
);
let allValid = true;
out.schedules.forEach((sch, i) => {
  const v = validate(input, sch.assignments);
  if (v.length) allValid = false;
  const stats = Object.values(sch.perRa);
  const tops = stats.reduce((a, r) => a + r.topsGranted, 0);
  const req = stats.reduce((a, r) => a + r.topsRequested, 0);
  const minTops = Math.min(...stats.map((r) => r.topsGranted));
  const backups = stats.reduce((a, r) => a + r.backupsGranted, 0);
  const neutrals = stats.reduce((a, r) => a + r.neutrals, 0);
  console.log(
    `#${String(i + 1).padStart(2)}  score ${sch.baseScore.toFixed(0).padStart(5)}  tops ${tops}/${req}` +
      ` (min ${minTops})  backups ${backups}  neutrals ${neutrals}  ${v.length ? `INVALID (${v.length})` : 'valid'}`,
  );
});
console.log(allValid && out.schedules.length >= 10 ? '\nPASS: 10+ valid schedules' : '\nFAIL');
