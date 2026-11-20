/**
 * Batch mode (spec 10.3): many simulations across RA counts and contention
 * levels → one CSV row each, to spot where the algorithm struggles.
 */
import { generate, type DeepPartial, type EngineSettings } from '@ra/engine';
import { buildReport, type SimReport } from './report.js';
import { simulate } from './simulate.js';

export type BatchConfig = {
  rasList: number[];
  contentionList: number[];
  seedsPerCell: number;
  baseSeed: number;
  weeks: number;
  extraDays: number;
  engine: DeepPartial<EngineSettings>;
};

/** Default grid: 10 RA counts × 5 contention levels × 2 seeds = 100 simulations. */
export const DEFAULT_BATCH: BatchConfig = {
  rasList: [8, 10, 12, 14, 16, 17, 18, 20, 22, 24],
  contentionList: [0, 0.25, 0.5, 0.75, 1],
  seedsPerCell: 2,
  baseSeed: 1,
  weeks: 16,
  extraDays: 0,
  engine: { maxRuns: 150, timeBudgetMs: 10_000 },
};

export type BatchRow = {
  ras: number;
  contention: number;
  seed: number;
  report: SimReport;
};

export function batchCells(cfg: BatchConfig): { ras: number; contention: number; seed: number }[] {
  const cells = [];
  for (const ras of cfg.rasList)
    for (const contention of cfg.contentionList)
      for (let k = 0; k < cfg.seedsPerCell; k++) cells.push({ ras, contention, seed: cfg.baseSeed + k });
  return cells;
}

export function runCell(cfg: BatchConfig, cell: { ras: number; contention: number; seed: number }): BatchRow {
  const sim = simulate({ ...cell, weeks: cfg.weeks, extraDays: cfg.extraDays, engine: { ...cfg.engine, seed: cell.seed } });
  return { ...cell, report: buildReport(sim, generate(sim.input)) };
}

export const CSV_COLUMNS = [
  'ras', 'contention', 'seed', 'nights', 'feasible', 'problem', 'submissions_invalid',
  'runs', 'failed_runs', 'duration_ms', 'pool', 'shortlist', 'diversity_pct',
  'best_score', 'top_pct', 'avg_tops_per_ra', 'min_tops', 'backup_pct', 'neutral_pct', 'comment_rules',
  'rules_met_pct', 'rules_partial_pct', 'rules_missed_pct', 'winner_base_rank', 'rules_met_without_comments',
] as const;

export function csvRow(row: BatchRow): string {
  const r = row.report;
  const b = r.best;
  const p = (x: number | undefined) => (x === undefined ? '' : (x * 100).toFixed(1));
  const values: (string | number)[] = [
    row.ras, row.contention, row.seed, r.nights, r.feasible ? 'yes' : 'no', r.problems[0] ?? '', r.submissionsWithErrors,
    r.runs, r.failedRuns, Math.round(r.durationMs), r.poolSize, r.shortlistSize, p(r.diversity),
    b ? b.score.toFixed(0) : '', p(b?.topPct), b ? b.avgTopsPerRa.toFixed(2) : '', b?.minTops ?? '', p(b?.backupPct),
    p(b?.neutralPct), r.commentRules,
    ...(r.comments && r.comments.rules > 0
      ? [p(r.comments.met / r.comments.rules), p(r.comments.partial / r.comments.rules), p(r.comments.missed / r.comments.rules),
         r.comments.winnerBaseRank, r.comments.metWithoutComments]
      : ['', '', '', r.comments?.winnerBaseRank ?? '', '']),
  ];
  return values.map(csvEscape).join(',');
}

export function toCsv(rows: BatchRow[]): string {
  return [CSV_COLUMNS.join(','), ...rows.map(csvRow)].join('\n') + '\n';
}

function csvEscape(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** RA count × contention table of average top-pick % (or ✗ when infeasible). */
export function summaryTable(rows: BatchRow[]): string {
  const rasList = [...new Set(rows.map((r) => r.ras))].sort((a, b) => a - b);
  const cList = [...new Set(rows.map((r) => r.contention))].sort((a, b) => a - b);
  const L = ['Top-pick % of shifts (min tops for any RA) by RA count × contention', ''];
  L.push('RAs  ' + cList.map((c) => `c=${c}`.padStart(12)).join(''));
  for (const ras of rasList) {
    let line = String(ras).padStart(3) + '  ';
    for (const c of cList) {
      const cell = rows.filter((r) => r.ras === ras && r.contention === c);
      const ok = cell.filter((r) => r.report.best);
      if (ok.length === 0) line += 'infeasible'.padStart(12);
      else {
        const avg = ok.reduce((a, r) => a + r.report.best!.topPct, 0) / ok.length;
        const min = Math.min(...ok.map((r) => r.report.best!.minTops));
        const bad = cell.length - ok.length;
        line += `${(avg * 100).toFixed(0)}% (${min})${bad ? '!' : ''}`.padStart(12);
      }
    }
    L.push(line);
  }
  if (rows.some((r) => !r.report.best)) L.push('', '! = some seeds in this cell were infeasible or found no schedule');
  return L.join('\n');
}
