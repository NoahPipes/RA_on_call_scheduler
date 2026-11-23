/**
 * The full pipeline (spec section 5.1):
 *   pre-flight → [construct → improve → validate → score → pool] × runs → rank → shortlist.
 *
 * ScheduleGenerator does the work in slices so a Web Worker can report
 * progress and honour a cancel button between slices. generate() is the
 * simple all-at-once version used by tests and the CLI.
 */
import { construct } from './construct';
import { improve } from './improve';
import { compileModel, type Model } from './model';
import { nightsDiffering, SchedulePool, signature } from './pool';
import { preflightModel } from './preflight';
import { chooseQuotas, computeCapacity, type QuotaCapacity } from './quotas';
import { createRng, mixSeed } from './rng';
import { scoreComments } from './rules';
import { scoreSchedule } from './score';
import { ScheduleState } from './state';
import type { EngineInput, EngineOutput, FeasibilityReport, ScheduleResult } from './types';
import { validate } from './validator';
import { clone } from './settings';

export type GenerateOptions = {
  /** Clock in ms; injectable for tests. Defaults to Date.now. */
  now?: () => number;
};

/** What the best schedule found so far looks like, scored with the real scorers (not the search's running totals). */
export type LiveStats = {
  /** How many schedules would be shortlisted for comment re-ranking right now. */
  shortlistSize: number;
  /** Best base + comment score among the shortlist: the number the Results page will rank by. */
  bestTotal: number;
  /** That schedule's base score and comment points. */
  bestBase: number;
  bestComment: number;
  /** Highest base score anywhere in the pool (can belong to a different schedule than bestTotal). */
  bestBaseInPool: number;
  shifts: number;
  topsGranted: number;
  /** Share of shifts that are someone's top pick (0..1). */
  topPct: number;
  /** Fewest top picks any single RA got. */
  minTops: number;
  backups: number;
  neutrals: number;
  rulesMet: number;
  rulesTotal: number;
  /** Base scores across the pool: worst, median, best. */
  poolMin: number;
  poolMedian: number;
  poolMax: number;
  /** Best base score over time: one point each time it improved. */
  history: { runs: number; best: number }[];
};

export type Progress = {
  runs: number;
  failedRuns: number;
  /** Runs that produced a valid schedule (runs − failed). */
  validRuns: number;
  /** Valid schedules kept as distinct from better ones. */
  accepted: number;
  /** Valid schedules thrown away for being too similar to a better one (or too low to keep). */
  rejected: number;
  maxRuns: number;
  elapsedMs: number;
  timeBudgetMs: number;
  poolSize: number;
  /** Best base score in the pool (kept for older callers; see `live` for the full picture). */
  bestScore: number | null;
  /** 0..1, whichever limit is closer. */
  fraction: number;
  live: LiveStats | null;
};

type Kept = { snapshot: number[][]; runIndex: number };

export class ScheduleGenerator {
  readonly feasibility: FeasibilityReport;
  private readonly m: Model;
  private readonly cap: QuotaCapacity | null;
  private readonly pool: SchedulePool<Kept>;
  private readonly now: () => number;
  private started: number | null = null;
  private elapsed = 0;
  private runs = 0;
  private failedRuns = 0;
  /** Runs whose result failed the validator. Should always be 0; non-zero means an engine bug. */
  invalidRuns = 0;
  private cancelled = false;
  private stoppedByTime = false;
  private accepted = 0;
  private rejected = 0;
  private poolVersion = 0;
  private history: { runs: number; best: number }[] = [];
  private lastBestBase = -Infinity;
  private liveCache: { version: number; at: number; stats: LiveStats | null } | null = null;

  constructor(
    private readonly input: EngineInput,
    opts: GenerateOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.m = compileModel(input);
    this.feasibility = preflightModel(this.m);
    this.cap = this.feasibility.ok ? computeCapacity(this.m) : null;
    const s = input.settings;
    this.pool = new SchedulePool<Kept>(this.m.N, s.diversityMinFraction, s.poolMax);
  }

  get done(): boolean {
    if (!this.feasibility.ok || this.cancelled) return true;
    if (this.runs >= this.input.settings.maxRuns) return true;
    return this.elapsed >= this.input.settings.timeBudgetMs;
  }

  cancel(): void {
    this.cancelled = true;
  }

  /** Do runs for up to `sliceMs` (at least one run). Returns true while there is more to do. */
  step(sliceMs = 50): boolean {
    if (this.done) return false;
    const s = this.input.settings;
    const sliceStart = this.now();
    if (this.started === null) this.started = sliceStart;
    do {
      this.runOnce(this.runs);
      this.runs++;
      this.elapsed = this.now() - this.started;
      if (this.elapsed >= s.timeBudgetMs && this.runs < s.maxRuns) this.stoppedByTime = true;
    } while (!this.done && this.now() - sliceStart < sliceMs);
    return !this.done;
  }

  get progress(): Progress {
    const s = this.input.settings;
    return {
      runs: this.runs,
      failedRuns: this.failedRuns,
      validRuns: this.runs - this.failedRuns,
      accepted: this.accepted,
      rejected: this.rejected,
      maxRuns: s.maxRuns,
      elapsedMs: this.elapsed,
      timeBudgetMs: s.timeBudgetMs,
      poolSize: this.pool.size,
      bestScore: this.pool.entries[0]?.score ?? null,
      fraction: Math.min(1, Math.max(this.runs / Math.max(1, s.maxRuns), this.elapsed / Math.max(1, s.timeBudgetMs))),
      live: this.liveStats(),
    };
  }

  /** Size of the shortlist that comment points re-rank (same rule as result()). */
  private shortlistSize(): number {
    const s = this.input.settings;
    const n = this.pool.entries.length;
    return Math.min(n, Math.max(s.shortlistMin, Math.ceil(s.shortlistPct * n)));
  }

  /**
   * Full scoring of the current shortlist. Recomputed only when the pool changed,
   * and at most every 250 ms while running, so progress reporting stays cheap.
   */
  private liveStats(): LiveStats | null {
    const entries = this.pool.entries;
    if (entries.length === 0) return null;
    const now = this.now();
    const c = this.liveCache;
    if (c && c.version === this.poolVersion && c.stats) return c.stats;
    if (c && !this.done && now - c.at < 250) return c.stats;

    const helper = new ScheduleState(this.m, { weekend: new Int32Array(0), weekday: new Int32Array(0) });
    let best: { total: number; base: number; comment: number; perRa: ReturnType<typeof scoreSchedule>['perRa']; rulesMet: number; rulesTotal: number } | null = null;
    for (const e of entries.slice(0, this.shortlistSize())) {
      const assignments = helper.toAssignments(e.data.snapshot);
      const { breakdown, perRa } = scoreSchedule(this.input, assignments);
      const cm = scoreComments(this.input, assignments);
      const total = breakdown.total + cm.commentScore;
      if (!best || total > best.total + 1e-9) {
        best = { total, base: breakdown.total, comment: cm.commentScore, perRa, rulesMet: cm.met, rulesTotal: cm.results.length };
      }
    }
    if (!best) return null;
    const ras = Object.values(best.perRa);
    const shifts = ras.reduce((a, r) => a + r.shifts, 0);
    const tops = ras.reduce((a, r) => a + r.topsGranted, 0);
    const scores = entries.map((e) => e.score); // sorted best first
    const stats: LiveStats = {
      shortlistSize: this.shortlistSize(),
      bestTotal: best.total,
      bestBase: best.base,
      bestComment: best.comment,
      bestBaseInPool: scores[0]!,
      shifts,
      topsGranted: tops,
      topPct: shifts ? tops / shifts : 0,
      minTops: ras.length ? Math.min(...ras.map((r) => r.topsGranted)) : 0,
      backups: ras.reduce((a, r) => a + r.backupsGranted, 0),
      neutrals: ras.reduce((a, r) => a + r.neutrals, 0),
      rulesMet: best.rulesMet,
      rulesTotal: best.rulesTotal,
      poolMin: scores[scores.length - 1]!,
      poolMedian: scores[Math.floor(scores.length / 2)]!,
      poolMax: scores[0]!,
      history: this.history,
    };
    this.liveCache = { version: this.poolVersion, at: now, stats };
    return stats;
  }

  private runOnce(runIndex: number): void {
    const m = this.m;
    const rng = createRng(mixSeed(this.input.settings.seed, runIndex));
    const q = chooseQuotas(m, this.cap!, rng, m.settings.construction.quotaNoise);
    const st = q ? construct(m, q, rng) : null;
    if (!st) {
      this.failedRuns++;
      return;
    }
    const { best, bestScore } = improve(st, rng);
    const assignments = st.toAssignments(best);
    if (validate(this.input, assignments).length > 0) {
      this.invalidRuns++;
      this.failedRuns++;
      return;
    }
    if (this.pool.offer(signature(best), bestScore, { snapshot: best, runIndex })) {
      this.accepted++;
      this.poolVersion++;
    } else {
      this.rejected++;
    }
    const top = this.pool.entries[0]?.score;
    if (top !== undefined && top > this.lastBestBase + 1e-9) {
      this.lastBestBase = top;
      this.history.push({ runs: this.runs + 1, best: top });
      if (this.history.length > 400) this.history = this.history.filter((_, i) => i % 2 === 0 || i === this.history.length - 1);
    }
  }

  result(): EngineOutput {
    const s = this.input.settings;
    const entries = this.pool.entries;
    const size = Math.min(entries.length, Math.max(s.shortlistMin, Math.ceil(s.shortlistPct * entries.length)));
    const shortlist = entries.slice(0, size);
    const helper = new ScheduleState(this.m, { weekend: new Int32Array(0), weekday: new Int32Array(0) });

    // Shortlist is chosen by base score; comments then re-rank it (spec 5.1 steps 6–7).
    const schedules: ScheduleResult[] = shortlist.map((e, i) => {
      const assignments = helper.toAssignments(e.data.snapshot);
      const { breakdown, perRa } = scoreSchedule(this.input, assignments);
      const c = scoreComments(this.input, assignments);
      return {
        assignments,
        baseScore: breakdown.total,
        commentScore: c.commentScore,
        totalScore: breakdown.total + c.commentScore,
        breakdown,
        perRa,
        runIndex: e.data.runIndex,
        baseRank: i + 1,
        ruleResults: c.results,
        rulesMet: c.met,
        rulesPartial: c.partial,
        rulesMissed: c.missed,
      };
    });
    schedules.sort((a, b) => b.totalScore - a.totalScore || a.baseRank - b.baseRank);

    let pairs = 0;
    let diffSum = 0;
    for (let i = 0; i < shortlist.length; i++) {
      for (let j = i + 1; j < shortlist.length; j++) {
        diffSum += nightsDiffering(shortlist[i]!.sig, shortlist[j]!.sig) / Math.max(1, this.m.N);
        pairs++;
      }
    }

    return {
      feasibility: this.feasibility,
      schedules,
      stats: {
        runs: this.runs,
        failedRuns: this.failedRuns,
        durationMs: this.elapsed,
        poolSize: entries.length,
        shortlistDiversity: pairs ? diffSum / pairs : 0,
        stoppedByTime: this.stoppedByTime,
        cancelled: this.cancelled,
      },
      settings: clone(s),
    };
  }
}

export function generate(input: EngineInput, opts: GenerateOptions = {}): EngineOutput {
  const g = new ScheduleGenerator(input, opts);
  while (g.step(1_000)) {
    /* keep going */
  }
  return g.result();
}
