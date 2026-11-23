/**
 * Engine contract (spec section 9). Everything here is plain data so it can be
 * passed to a Web Worker, stored as JSON in Postgres, or read from a CLI file.
 *
 * Dates are ISO calendar dates ("YYYY-MM-DD"). A night is identified by the
 * date it starts.
 */

export type ISODate = string;
export type RaId = string;

/** 0 = Sunday ... 6 = Saturday (same as JS Date#getUTCDay). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type Night = {
  date: ISODate;
  /** How many RAs must be on call this night (0 nights should simply be omitted). */
  required: number;
  isWeekend: boolean;
  /** Admin pre-assignments ("Noah must have Oct 31"). */
  lockedRaIds: RaId[];
  /** Admin bans for this night. */
  forbiddenRaIds: RaId[];
  /**
   * Finals-week night: the shift runs longer (e.g. 5pm–8am instead of 8pm–8am).
   * Informational only: the algorithm treats it like any other night. Only
   * present when true.
   */
  finals?: boolean;
};

// ---------------------------------------------------------------------------
// Comment rules (section 6.1). Scored in phase 3; defined here because they
// are part of the engine input contract.
// ---------------------------------------------------------------------------

export type RuleStrength = 1 | 2 | 3;

export type Rule =
  | { type: 'prefer_weekday'; weekdays: Weekday[]; strength: RuleStrength }
  | { type: 'avoid_weekday'; weekdays: Weekday[]; strength: RuleStrength }
  | {
      type: 'prefer_period';
      /** Either a third of the term or an explicit date range. */
      period: 'early' | 'middle' | 'late' | { start: ISODate; end: ISODate };
      strength: RuleStrength;
    }
  | { type: 'avoid_period'; start: ISODate; end: ISODate; strength: RuleStrength }
  | { type: 'after_ra'; otherRaId: RaId; withinNights: number; strength: RuleStrength }
  | { type: 'before_ra'; otherRaId: RaId; withinNights: number; strength: RuleStrength }
  | { type: 'apart_from_ra'; otherRaId: RaId; atLeastNights: number; strength: RuleStrength }
  | { type: 'spread_out'; strength: RuleStrength }
  | { type: 'bunch_up'; strength: RuleStrength }
  | { type: 'note_only'; text: string };

export type RaInput = {
  id: RaId;
  name: string;
  top: ISODate[];
  backup: ISODate[];
  blackout: ISODate[];
  rules: Rule[];
};

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

/** Base-score weights (section 5.4) plus the comment multiplier (6.3). */
export type Weights = {
  topPick: number;
  backup: number;
  neutral: number;
  /** Applied as weight × (max − min top picks granted across RAs). */
  fairness: number;
  /** Applied per pair of an RA's shifts exactly `tightSpacingDays` apart. */
  tightSpacing: number;
  tightSpacingDays: number;
  /** Applied per RA with `clumpMinShifts`+ shifts inside any `clumpWindowDays` window. */
  clumping: number;
  clumpWindowDays: number;
  clumpMinShifts: number;
  /** Comment score = Σ satisfaction × strength × commentMultiplier. */
  commentMultiplier: number;
  /** A comment rule counts as "met" (green) at or above this satisfaction. */
  ruleMetAt: number;
  /** ...and "missed" (red) below this; in between is "partly met" (amber). */
  ruleMissedBelow: number;
};

/** Tuning for "hardest nights first" construction (section 5.2). */
export type ConstructionSettings = {
  /** Weight of "few RAs marked it as a top pick". */
  topScarcityWeight: number;
  /** Weight of "few RAs still eligible". */
  eligibilityWeight: number;
  /** Small bump for weekend nights. */
  weekendBump: number;
  /** Max random noise added to each night's difficulty. */
  noise: number;
  /** Limited backtracking: how many undo steps one run may use before it is abandoned. */
  backtrackLimit: number;
  /** Random noise used when deciding who carries the extra shift(s) in a run. */
  quotaNoise: number;
};

/** Local search / simulated annealing (section 5.3). */
export type LocalSearchSettings = {
  /** Stop after this many moves without a new best. */
  maxNoImprove: number;
  /** Hard cap on moves per run (safety valve). */
  maxMoves: number;
  /** Starting temperature (score points). 0 disables annealing. */
  initialTemperature: number;
  /** Temperature is multiplied by this after every move. */
  coolingRate: number;
};

export type EngineSettings = {
  minGapDays: number;
  weekendQuota: 'auto' | number;
  weights: Weights;
  timeBudgetMs: number;
  maxRuns: number;
  /** Fraction of the pool kept for comment re-ranking (0.05 = top 5%). */
  shortlistPct: number;
  /** Shortlist never smaller than this (if the pool has enough schedules). */
  shortlistMin: number;
  /** Maximum schedules kept in the pool. */
  poolMax: number;
  /** A new schedule must differ on at least this fraction of nights from every better one. */
  diversityMinFraction: number;
  /** RA ids that should carry the extra shift when shifts don't divide evenly. */
  extraShiftPins: RaId[];
  construction: ConstructionSettings;
  localSearch: LocalSearchSettings;
  seed: number;
};

export type EngineInput = {
  nights: Night[];
  ras: RaInput[];
  settings: EngineSettings;
};

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

/** date → RA ids on call that night. */
export type Assignments = Record<ISODate, RaId[]>;

export type RaStats = {
  shifts: number;
  weekendShifts: number;
  weekdayShifts: number;
  topsGranted: number;
  backupsGranted: number;
  neutrals: number;
  topsRequested: number;
  tightPairs: number;
  clumped: boolean;
  /** True if this RA carries one of the extra (⌈T/R⌉) shifts. */
  extraShift: boolean;
};

export type ScoreBreakdown = {
  topPick: number;
  backup: number;
  neutral: number;
  fairness: number;
  tightSpacing: number;
  clumping: number;
  total: number;
};

export type ScheduleResult = {
  assignments: Assignments;
  baseScore: number;
  commentScore: number;
  /** baseScore + commentScore; the shortlist is ordered by this. */
  totalScore: number;
  breakdown: ScoreBreakdown;
  perRa: Record<RaId, RaStats>;
  /** Index of the run that produced it (for reproducibility / debugging). */
  runIndex: number;
  /** 1-based rank by base score alone (before comment re-ranking). */
  baseRank: number;
  /** One entry per scored (non-note) comment rule. */
  ruleResults: RuleResultData[];
  rulesMet: number;
  rulesPartial: number;
  rulesMissed: number;
};

export type RuleResultData = {
  raId: RaId;
  ruleIndex: number;
  rule: Rule;
  satisfaction: number;
  status: 'met' | 'partial' | 'missed';
  points: number;
};

export type FeasibilityReport = {
  ok: boolean;
  problems: string[];
  /** Non-fatal notes (e.g. an RA can't take an extra shift). */
  warnings: string[];
};

export type EngineStats = {
  runs: number;
  failedRuns: number;
  durationMs: number;
  poolSize: number;
  /** Mean fraction of nights that differ between pairs of shortlisted schedules. */
  shortlistDiversity: number;
  /** True if stopped by the time budget rather than maxRuns (then re-run with maxRuns = runs to reproduce). */
  stoppedByTime: boolean;
  cancelled: boolean;
};

export type EngineOutput = {
  feasibility: FeasibilityReport;
  schedules: ScheduleResult[];
  stats: EngineStats;
  /** Echo of the settings used, so a run can be stored and re-run exactly. */
  settings: EngineSettings;
};

export type Violation = {
  rule:
    | 'coverage'
    | 'unknown_night'
    | 'unknown_ra'
    | 'duplicate_ra'
    | 'even_load'
    | 'even_weekends'
    | 'min_gap'
    | 'blackout'
    | 'lock'
    | 'forbidden';
  message: string;
  date?: ISODate;
  raId?: RaId;
};
