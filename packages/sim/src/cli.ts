/**
 * Command-line simulator (the only Node-specific file in this package).
 *
 *   npm run sim -- --ras 16 --weeks 16 --contention 0.6 --seed 42
 *   npm run sim -- batch --out batch.csv
 *   npm run sim -- --help
 */
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { ScheduleGenerator, type DeepPartial, type EngineSettings } from '@ra/engine';
import { batchCells, DEFAULT_BATCH, runCell, summaryTable, toCsv, type BatchConfig, type BatchRow } from './batch';
import { createLlmCommentWriter, createLlmParser } from '@ra/comments';
import { compareRules, type Agreement } from './agreement';
import { buildReport, formatReport } from './report';
import { simulate, type Simulation } from './simulate';

const HELP = `RA On-Call Simulator

Single simulation:
  npm run sim -- [options]
    --ras N            number of fake RAs (default 16)
    --weeks N          term length in weeks (default 16)
    --days N           extra days on top of the weeks (default 0)
    --start DATE       first night, YYYY-MM-DD (default 2026-08-24)
    --preset ID        academic calendar: mizzou-fall-2026 or mizzou-spring-2027 (sets dates, break, finals week)
    --double-first-game  make the first (simulated) home football Saturday a two-RA night
    --double-dates D,D   extra two-RA nights, YYYY-MM-DD comma-separated
    --contention X     0 = everyone wants different nights, 1 = everyone wants the same (default 0.5)
    --seed N           random seed for fake RAs and the generator (default 1)
    --runs N           generator run count (default: term setting, 5000)
    --ms N             generator time budget in ms (default: term setting, 30000)
    --details          print a per-RA table
    --no-rules         don't attach any comment rules
    --parser P         where comment rules come from: intended (default; the rules each
                       template expresses), none (no rules), or llm (parse the comment
                       text with the AI parser; needs ANTHROPIC_API_KEY)
    --llm-comments     have the AI rewrite each templated comment in natural wording,
                       then parse it with the AI parser (needs ANTHROPIC_API_KEY)
    --save-input FILE  write the engine input (JSON) to FILE
    --save-output FILE write the engine output (JSON) to FILE

Batch mode (CSV):
  npm run sim -- batch [options]
    --ras-list 8,10,...       RA counts (default ${DEFAULT_BATCH.rasList.join(',')})
    --contention-list 0,0.5   contention levels (default ${DEFAULT_BATCH.contentionList.join(',')})
    --seeds N                 seeds per cell (default ${DEFAULT_BATCH.seedsPerCell})
    --weeks N / --days N      term length (default ${DEFAULT_BATCH.weeks} weeks)
    --runs N / --ms N         per simulation (default ${DEFAULT_BATCH.engine.maxRuns} runs / ${DEFAULT_BATCH.engine.timeBudgetMs} ms)
    --jobs N                  simulations in parallel (default: CPU cores − 1)
    --out FILE                CSV path (default batch-results.csv)
`;

// npm changes directory to the package; resolve user paths against where npm was run.
const userPath = (p: string) => resolve(process.env.INIT_CWD ?? process.cwd(), p);
const num = (v: string | undefined, name: string): number | undefined => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`--${name} must be a number (got "${v}")`);
  return n;
};
const list = (v: string | undefined, name: string) => v?.split(',').map((x) => num(x.trim(), name)!);

function engineOverrides(runs?: number, ms?: number, seed?: number): DeepPartial<EngineSettings> {
  const e: DeepPartial<EngineSettings> = {};
  if (runs !== undefined) e.maxRuns = runs;
  if (ms !== undefined) e.timeBudgetMs = ms;
  if (seed !== undefined) e.seed = seed;
  return e;
}

/** Replace each fake RA's rules with what a parser makes of their comment text. */
async function applyParser(sim: Simulation, mode: 'none' | 'llm', rewrite: boolean): Promise<Agreement | null> {
  if (mode === 'none') {
    for (const ra of sim.input.ras) ra.rules = [];
    return null;
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('--parser llm / --llm-comments need ANTHROPIC_API_KEY set in your terminal (see packages/comments/README.md).');
  }
  const parser = createLlmParser({ model: process.env.COMMENT_PARSER_MODEL || undefined });
  const writer = rewrite ? createLlmCommentWriter({ model: process.env.COMMENT_PARSER_MODEL || undefined }) : null;
  const roster = sim.ras.map((r) => ({ id: r.id, firstName: r.firstName, lastName: r.lastName }));
  const withComments = sim.ras.filter((r) => r.comment);
  console.error(`Parsing ${withComments.length} comments with the AI parser…`);
  const pairs = await mapLimit(withComments, 4, async (ra) => {
    if (writer) ra.comment = await writer.rewrite(ra.comment!, ra.firstName);
    const res = await parser.parse({
      comment: ra.comment!, authorId: ra.id, roster, termStart: sim.term.startDate, termEnd: sim.term.endDate,
    });
    for (const issue of res.issues) console.error(`  ! ${ra.firstName}: ${issue}`);
    sim.input.ras.find((r) => r.id === ra.id)!.rules = res.rules;
    return { who: ra.firstName, intended: ra.intendedRules, parsed: res.rules };
  });
  for (const ra of sim.input.ras) if (!sim.ras.find((r) => r.id === ra.id)?.comment) ra.rules = [];
  return compareRules(pairs);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!);
      }
    }),
  );
  return out;
}

function formatAgreement(a: Agreement): string {
  const pc = (x: number, n: number) => (n ? `${Math.round((100 * x) / n)}%` : '-');
  const L = [
    '',
    `AI parser vs. intended rules: recovered ${a.recovered}/${a.intended} (${pc(a.recovered, a.intended)}), ` +
      `strength matched ${a.strengthMatched}/${a.recovered} (${pc(a.strengthMatched, a.recovered)}), ${a.extra} extra rule(s)`,
  ];
  for (const m of a.missedExamples) L.push(`  missed: ${m}`);
  return L.join('\n');
}

async function single(args: string[]): Promise<void> {
  const { values: v } = parseArgs({
    args,
    options: {
      ras: { type: 'string' }, weeks: { type: 'string' }, days: { type: 'string' }, start: { type: 'string' },
      preset: { type: 'string' }, 'double-first-game': { type: 'boolean' }, 'double-dates': { type: 'string' },
      contention: { type: 'string' }, seed: { type: 'string' }, runs: { type: 'string' }, ms: { type: 'string' },
      details: { type: 'boolean' }, 'no-rules': { type: 'boolean' }, parser: { type: 'string' },
      'llm-comments': { type: 'boolean' },
      'save-input': { type: 'string' }, 'save-output': { type: 'string' }, help: { type: 'boolean', short: 'h' },
    },
  });
  if (v.help) return void console.log(HELP);
  const seed = num(v.seed, 'seed') ?? 1;
  const sim = simulate({
    ras: num(v.ras, 'ras') ?? 16,
    weeks: num(v.weeks, 'weeks') ?? 16,
    extraDays: num(v.days, 'days') ?? 0,
    start: v.start,
    preset: v.preset,
    doubleFirstGame: v['double-first-game'],
    doubleDates: v['double-dates']?.split(',').map((d) => d.trim()).filter(Boolean),
    contention: num(v.contention, 'contention') ?? 0.5,
    seed,
    attachRules: !v['no-rules'],
    engine: engineOverrides(num(v.runs, 'runs'), num(v.ms, 'ms'), seed),
  });
  const parserMode = v['llm-comments'] ? 'llm' : (v.parser ?? 'intended');
  if (!['intended', 'none', 'llm'].includes(parserMode)) throw new Error('--parser must be intended, none or llm');
  const agreement =
    parserMode === 'intended' || v['no-rules'] ? null : await applyParser(sim, parserMode as 'none' | 'llm', !!v['llm-comments']);
  if (v['save-input']) writeFileSync(userPath(v['save-input']), JSON.stringify(sim.input, null, 2));

  const g = new ScheduleGenerator(sim.input);
  const tty = process.stderr.isTTY;
  while (g.step(250)) {
    const p = g.progress;
    const bar = '█'.repeat(Math.round(p.fraction * 30)).padEnd(30, '░');
    const line = `${bar} ${String(Math.round(p.fraction * 100)).padStart(3)}%  runs ${p.runs}  pool ${p.poolSize}  best ${p.live ? p.live.bestTotal.toFixed(0) : '-'}`;
    if (tty) process.stderr.write(`\r${line}`);
  }
  if (tty) process.stderr.write('\r'.padEnd(90) + '\r');
  const out = g.result();
  if (v['save-output']) writeFileSync(userPath(v['save-output']), JSON.stringify(out, null, 2));
  console.log(formatReport(buildReport(sim, out), { details: v.details }));
  if (agreement) console.log(formatAgreement(agreement));
  if (g.invalidRuns > 0) {
    console.error(`\nENGINE BUG: ${g.invalidRuns} runs produced a schedule that failed validation.`);
    process.exitCode = 1;
  }
}

async function batch(args: string[]): Promise<void> {
  const { values: v } = parseArgs({
    args,
    options: {
      'ras-list': { type: 'string' }, 'contention-list': { type: 'string' }, seeds: { type: 'string' },
      seed: { type: 'string' }, weeks: { type: 'string' }, days: { type: 'string' }, runs: { type: 'string' },
      ms: { type: 'string' }, jobs: { type: 'string' }, out: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    },
  });
  if (v.help) return void console.log(HELP);
  const cfg: BatchConfig = {
    rasList: list(v['ras-list'], 'ras-list') ?? DEFAULT_BATCH.rasList,
    contentionList: list(v['contention-list'], 'contention-list') ?? DEFAULT_BATCH.contentionList,
    seedsPerCell: num(v.seeds, 'seeds') ?? DEFAULT_BATCH.seedsPerCell,
    baseSeed: num(v.seed, 'seed') ?? DEFAULT_BATCH.baseSeed,
    weeks: num(v.weeks, 'weeks') ?? DEFAULT_BATCH.weeks,
    extraDays: num(v.days, 'days') ?? DEFAULT_BATCH.extraDays,
    engine: { ...DEFAULT_BATCH.engine, ...engineOverrides(num(v.runs, 'runs'), num(v.ms, 'ms')) },
  };
  const cells = batchCells(cfg);
  const jobs = Math.max(1, Math.min(cells.length, num(v.jobs, 'jobs') ?? Math.max(1, availableParallelism() - 1)));
  const outPath = userPath(v.out ?? 'batch-results.csv');
  console.error(`Running ${cells.length} simulations on ${jobs} thread(s)…`);

  const rows: BatchRow[] = new Array(cells.length);
  let next = 0;
  let done = 0;
  const t0 = Date.now();
  const startWorker = () =>
    new Promise<void>((resolveWorker, reject) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { cfg } });
      const feed = () => {
        if (next >= cells.length) return void w.terminate().then(() => resolveWorker());
        const i = next++;
        w.postMessage({ i, cell: cells[i] });
      };
      w.on('message', (m: { i: number; row: BatchRow }) => {
        rows[m.i] = m.row;
        done++;
        const r = m.row.report;
        console.error(
          `[${String(done).padStart(3)}/${cells.length}] ras=${m.row.ras} c=${m.row.contention} seed=${m.row.seed}  ` +
            (r.best ? `top ${(r.best.topPct * 100).toFixed(0)}%  min ${r.best.minTops}` : r.feasible ? 'no schedule' : 'infeasible'),
        );
        feed();
      });
      w.on('error', reject);
      feed();
    });
  await Promise.all(Array.from({ length: jobs }, startWorker));

  writeFileSync(outPath, toCsv(rows));
  console.log(summaryTable(rows));
  console.log(`\n${rows.length} simulations in ${((Date.now() - t0) / 1000).toFixed(0)} s. CSV written to ${outPath}`);
}

function workerMain(): void {
  const { cfg } = workerData as { cfg: BatchConfig };
  parentPort!.on('message', (m: { i: number; cell: { ras: number; contention: number; seed: number } }) => {
    parentPort!.postMessage({ i: m.i, row: runCell(cfg, m.cell) });
  });
}

if (!isMainThread) workerMain();
else {
  const [first, ...rest] = process.argv.slice(2);
  const run = first === 'batch' ? batch(rest) : single(process.argv.slice(2));
  run.catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
}
