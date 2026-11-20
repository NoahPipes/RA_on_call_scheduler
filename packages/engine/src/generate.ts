/**
 * The full pipeline (spec section 5.1):
 *   pre-flight → [construct → improve → validate → score → pool] × runs → rank → shortlist.
 *
 * ScheduleGenerator does the work in slices so a Web Worker can report
 * progress and honour a cancel button between slices. generate() is the
 * simple all-at-once version used by tests and the CLI.
 */
import { construct } from './construct.js';
import { improve } from './improve.js';
import { compileModel, type Model } from './model.js';
import { nightsDiffering, SchedulePool, signature } from './pool.js';
import { preflightModel } from './preflight.js';
import { chooseQuotas, computeCapacity, type QuotaCapacity } from './quotas.js';
import { createRng, mixSeed } from './rng.js';
import { scoreComments } from './rules.js';
import { scoreSchedule } from './score.js';
import { ScheduleState } from './state.js';
import type { EngineInput, EngineOutput, FeasibilityReport, ScheduleResult } from './types.js';
import { validate } from './validator.js';
import { clone } from './settings.js';

export type GenerateOptions = {
  /** Clock in ms; injectable for tests. Defaults to Date.now. */
  now?: () => number;
};

export type Progress = {
  runs: number;
  failedRuns: number;
  maxRuns: number;
  elapsedMs: number;
  timeBudgetMs: number;
  poolSize: number;
  bestScore: number | null;
  /** 0..1, whichever limit is closer. */
  fraction: number;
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
      maxRuns: s.maxRuns,
      elapsedMs: this.elapsed,
      timeBudgetMs: s.timeBudgetMs,
      poolSize: this.pool.size,
      bestScore: this.pool.entries[0]?.score ?? null,
      fraction: Math.min(1, Math.max(this.runs / Math.max(1, s.maxRuns), this.elapsed / Math.max(1, s.timeBudgetMs))),
    };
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
    this.pool.offer(signature(best), bestScore, { snapshot: best, runIndex });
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
