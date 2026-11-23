/**
 * The ONE place where default numbers live. Every value the spec marks as a
 * default is a field here, so the admin can edit it per term (it is stored in
 * terms.settings as JSON) and it is snapshotted with every run.
 */
import type { EngineSettings, ISODate, RaId, Weekday, Weights } from './types';

export const DEFAULT_WEIGHTS: Weights = {
  topPick: 10,
  backup: 4,
  neutral: -2,
  fairness: -5,
  tightSpacing: -1,
  tightSpacingDays: 2,
  clumping: -1,
  clumpWindowDays: 7,
  clumpMinShifts: 3,
  commentMultiplier: 6,
  ruleMetAt: 0.75,
  ruleMissedBelow: 0.25,
};

export const DEFAULT_ENGINE_SETTINGS: EngineSettings = {
  minGapDays: 2,
  weekendQuota: 'auto',
  weights: DEFAULT_WEIGHTS,
  timeBudgetMs: 30_000,
  maxRuns: 5_000,
  shortlistPct: 0.05,
  shortlistMin: 10,
  poolMax: 500,
  diversityMinFraction: 0.1,
  extraShiftPins: [],
  construction: {
    topScarcityWeight: 1,
    eligibilityWeight: 2,
    weekendBump: 0.15,
    noise: 0.35,
    backtrackLimit: 20,
    quotaNoise: 2,
  },
  localSearch: {
    maxNoImprove: 2_000,
    maxMoves: 20_000,
    initialTemperature: 3,
    coolingRate: 0.997,
  },
  seed: 1,
};

/** Per-night admin override (stored in night_overrides). */
export type NightOverride = {
  date: ISODate;
  /** 0 = excluded night. */
  required?: number;
  /** Admin can mark any night as weekend / not weekend manually. */
  isWeekend?: boolean;
  lockedRaIds?: RaId[];
  forbiddenRaIds?: RaId[];
};

/** A labelled run of consecutive dates (inclusive), e.g. "Thanksgiving recess". */
export type NamedRange = { name: string; start: ISODate; end: ISODate };

/** Everything the admin edits on the Term settings page (section 3). */
export type TermSettings = {
  startDate: ISODate;
  endDate: ISODate;
  /** ISO date-time; null = no deadline yet. */
  submissionDeadline: string | null;
  excludedDates: ISODate[];
  /**
   * Academic breaks (fall/Thanksgiving recess, spring recess...): nights in these
   * ranges need nobody and are not scheduled. A per-night override can still
   * force a specific night back in.
   */
  breaks: NamedRange[];
  /** Finals weeks: nights here are flagged for RAs as the longer finals shift. Does not change scheduling. */
  finalsRanges: NamedRange[];
  /** Usual shift hours, shown to RAs. */
  shiftHours: string;
  /** Shift hours on finals-week nights. */
  finalsShiftHours: string;
  /** RAs per night unless overridden. */
  defaultRequired: number;
  weekendWeekdays: Weekday[];
  weekendQuota: 'auto' | number;
  minGapDays: number;
  /** Top picks per RA = shifts per RA (⌈T/R⌉) + this. */
  topPicksExtra: number;
  /** 'same_as_top' or an explicit count. */
  backupsPerRa: 'same_as_top' | number;
  blackoutMin: number;
  blackoutMax: number;
  commentMaxLength: number;
  extraShiftPins: RaId[];
  /** Generator tuning ("Advanced" panel). */
  generator: Omit<EngineSettings, 'minGapDays' | 'weekendQuota' | 'extraShiftPins' | 'seed'>;
};

export function defaultTermSettings(startDate: ISODate, endDate: ISODate): TermSettings {
  const { minGapDays, weekendQuota, extraShiftPins: _p, seed: _s, ...generator } = DEFAULT_ENGINE_SETTINGS;
  return {
    startDate,
    endDate,
    submissionDeadline: null,
    excludedDates: [],
    breaks: [],
    finalsRanges: [],
    shiftHours: '8pm–8am',
    finalsShiftHours: '5pm–8am',
    defaultRequired: 1,
    weekendWeekdays: [4, 5, 6],
    weekendQuota,
    minGapDays,
    topPicksExtra: 0,
    backupsPerRa: 'same_as_top',
    blackoutMin: 10,
    blackoutMax: 20,
    commentMaxLength: 500,
    extraShiftPins: [],
    generator: clone(generator),
  };
}

export function toEngineSettings(term: TermSettings, seed: number): EngineSettings {
  return {
    ...clone(term.generator),
    minGapDays: term.minGapDays,
    weekendQuota: term.weekendQuota,
    extraShiftPins: [...term.extraShiftPins],
    seed,
  };
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends (infer U)[] ? U[] : T[K] extends object ? DeepPartial<T[K]> : T[K];
};

/** Fill any missing fields from the defaults (handy for tests, CLI and older stored settings). */
export function withDefaults(partial: DeepPartial<EngineSettings> = {}): EngineSettings {
  return mergeSettings(DEFAULT_ENGINE_SETTINGS, partial);
}

/** Apply a partial patch on top of complete settings (nested groups are merged, not replaced). */
export function mergeSettings(base: EngineSettings, patch: DeepPartial<EngineSettings> = {}): EngineSettings {
  const d = clone(base);
  return {
    ...d,
    ...stripUndefined(patch),
    weights: { ...d.weights, ...stripUndefined(patch.weights ?? {}) },
    construction: { ...d.construction, ...stripUndefined(patch.construction ?? {}) },
    localSearch: { ...d.localSearch, ...stripUndefined(patch.localSearch ?? {}) },
    extraShiftPins: (patch.extraShiftPins as RaId[] | undefined) ?? d.extraShiftPins,
  } as EngineSettings;
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = v;
  return out as Partial<T>;
}

/** Deep copy of plain JSON data (settings are always plain data). */
export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
