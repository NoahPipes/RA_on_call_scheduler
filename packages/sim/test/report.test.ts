import { generate } from '@ra/engine';
import { describe, expect, it } from 'vitest';
import { batchCells, buildReport, CSV_COLUMNS, DEFAULT_BATCH, formatReport, runCell, simulate, summaryTable, toCsv } from '../src/index.js';

describe('report', () => {
  const sim = simulate({ ras: 16, seed: 42, contention: 0.6, engine: { maxRuns: 30 } });
  const out = generate(sim.input);
  const report = buildReport(sim, out);

  it('summarises the best schedule', () => {
    expect(report.feasible).toBe(true);
    expect(report.best!.shifts).toBe(112);
    expect(report.best!.topPct).toBeGreaterThan(0.3);
    expect(report.best!.topPct + report.best!.backupPct + report.best!.neutralPct).toBeCloseTo(1);
    expect(report.rows).toHaveLength(16);
    expect(report.runs).toBe(30);
    expect(report.shortlistSize).toBeGreaterThanOrEqual(10);
  });

  it('formats every section of spec 10.3', () => {
    const text = formatReport(report, { details: true });
    for (const s of ['Feasible?  yes', 'Top picks granted:', 'Backups granted:', 'Neutral nights:', 'Comment rules:', 'Generator:', 'Diversity:', 'Aaron']) {
      expect(text).toContain(s);
    }
  });

  it('shows which pre-flight check failed', () => {
    const bad = simulate({ ras: 15, seed: 1, contention: 0.5, engine: { weekendQuota: 3 } });
    const text = formatReport(buildReport(bad, generate(bad.input)));
    expect(text).toContain('Feasible?  NO');
    expect(text).toContain('3 per RA × 15 RAs = 45');
  });
});

describe('batch', () => {
  it('default grid is 100 simulations across RA counts 8–24', () => {
    const cells = batchCells(DEFAULT_BATCH);
    expect(cells).toHaveLength(100);
    expect(Math.min(...cells.map((c) => c.ras))).toBe(8);
    expect(Math.max(...cells.map((c) => c.ras))).toBe(24);
  });

  it('produces a CSV row per simulation and a summary table', () => {
    const cfg = { ...DEFAULT_BATCH, rasList: [8, 24], contentionList: [0, 1], seedsPerCell: 1, engine: { maxRuns: 5 } };
    const rows = batchCells(cfg).map((c) => runCell(cfg, c));
    const csv = toCsv(rows).trim().split('\n');
    expect(csv[0]).toBe(CSV_COLUMNS.join(','));
    expect(csv).toHaveLength(5);
    for (const line of csv.slice(1)) expect(line.split(',').length).toBe(CSV_COLUMNS.length);
    const table = summaryTable(rows);
    expect(table).toMatch(/^\s+8 /m);
    expect(table).toMatch(/^\s+24 /m);
  });

  it('escapes problem text containing commas', () => {
    const cfg = { ...DEFAULT_BATCH, engine: { maxRuns: 1, weekendQuota: 3 } };
    const row = runCell(cfg as any, { ras: 15, contention: 0, seed: 1 });
    expect(toCsv([row])).toContain('"Fixed weekend count');
  });
});
