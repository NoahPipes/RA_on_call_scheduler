/**
 * Compiles an EngineInput into dense, index-based arrays for speed.
 * Internal to the engine; nothing outside should depend on this shape.
 */
import { dayNumber } from './dates.js';
import type { EngineInput, EngineSettings, Night, RaInput } from './types.js';

export const PREF_NEUTRAL = 0;
export const PREF_TOP = 1;
export const PREF_BACKUP = 2;
export const PREF_BLACKOUT = 3;

export type Bounds = { min: number; max: number };

export type Model = {
  input: EngineInput;
  settings: EngineSettings;
  nights: Night[]; // sorted by date
  N: number;
  day: Int32Array; // day number per night
  isWeekend: Uint8Array;
  required: Int32Array;
  dateIndex: Map<string, number>;
  ras: RaInput[];
  R: number;
  raIndex: Map<string, number>;
  /** pref[r*N+n] = PREF_* */
  pref: Uint8Array;
  /** avail[r*N+n] = 1 if not blacked out and not forbidden */
  avail: Uint8Array;
  /** Locked RA indexes per night. */
  locked: number[][];
  lockedSet: Uint8Array; // r*N+n
  lockedTotal: Int32Array;
  lockedWk: Int32Array;
  lockedWd: Int32Array;
  /** Count of nights each RA marked top, per kind. */
  topsWk: Int32Array;
  topsWd: Int32Array;
  T: number; // total slots
  W: number; // weekend slots
  D: number; // weekday slots
  total: Bounds;
  weekend: Bounds;
  weekday: Bounds;
  minGap: number;
  /** Unknown ids / dates referenced by the input (reported by pre-flight). */
  unknownRefs: string[];
};

export function compileModel(input: EngineInput): Model {
  const settings = input.settings;
  const nights = [...input.nights].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const N = nights.length;
  const R = input.ras.length;
  const day = new Int32Array(N);
  const isWeekend = new Uint8Array(N);
  const required = new Int32Array(N);
  const dateIndex = new Map<string, number>();
  const unknownRefs: string[] = [];
  nights.forEach((nt, i) => {
    day[i] = dayNumber(nt.date);
    isWeekend[i] = nt.isWeekend ? 1 : 0;
    required[i] = nt.required;
    if (dateIndex.has(nt.date)) unknownRefs.push(`Night ${nt.date} appears more than once.`);
    dateIndex.set(nt.date, i);
  });
  const raIndex = new Map<string, number>();
  input.ras.forEach((ra, r) => {
    if (raIndex.has(ra.id)) unknownRefs.push(`RA id ${ra.id} appears more than once.`);
    raIndex.set(ra.id, r);
  });

  const pref = new Uint8Array(R * N);
  const avail = new Uint8Array(R * N).fill(1);
  const topsWk = new Int32Array(R);
  const topsWd = new Int32Array(R);
  input.ras.forEach((ra, r) => {
    const mark = (dates: string[], kind: number) => {
      for (const d of dates) {
        const n = dateIndex.get(d);
        if (n === undefined) continue; // dates outside the term / excluded are ignored
        pref[r * N + n] = kind;
      }
    };
    // Order matters only for malformed input with overlaps: blackout wins.
    mark(ra.backup, PREF_BACKUP);
    mark(ra.top, PREF_TOP);
    mark(ra.blackout, PREF_BLACKOUT);
    for (let n = 0; n < N; n++) {
      const p = pref[r * N + n];
      if (p === PREF_BLACKOUT) avail[r * N + n] = 0;
      if (p === PREF_TOP) {
        if (isWeekend[n]) topsWk[r]!++;
        else topsWd[r]!++;
      }
    }
  });

  const locked: number[][] = nights.map(() => []);
  const lockedSet = new Uint8Array(R * N);
  const lockedTotal = new Int32Array(R);
  const lockedWk = new Int32Array(R);
  const lockedWd = new Int32Array(R);
  nights.forEach((nt, n) => {
    for (const id of nt.forbiddenRaIds) {
      const r = raIndex.get(id);
      if (r === undefined) unknownRefs.push(`Night ${nt.date} forbids unknown RA id ${id}.`);
      else avail[r * N + n] = 0;
    }
    for (const id of nt.lockedRaIds) {
      const r = raIndex.get(id);
      if (r === undefined) {
        unknownRefs.push(`Night ${nt.date} is locked to unknown RA id ${id}.`);
        continue;
      }
      if (lockedSet[r * N + n]) continue;
      lockedSet[r * N + n] = 1;
      locked[n]!.push(r);
      lockedTotal[r]!++;
      if (isWeekend[n]) lockedWk[r]!++;
      else lockedWd[r]!++;
    }
  });

  let T = 0;
  let W = 0;
  for (let n = 0; n < N; n++) {
    T += required[n]!;
    if (isWeekend[n]) W += required[n]!;
  }
  const D = T - W;
  const safeR = Math.max(R, 1);
  const total = { min: Math.floor(T / safeR), max: Math.ceil(T / safeR) };
  let weekend: Bounds;
  let weekday: Bounds;
  if (settings.weekendQuota === 'auto') {
    weekend = { min: Math.floor(W / safeR), max: Math.ceil(W / safeR) };
    weekday = { min: Math.floor(D / safeR), max: Math.ceil(D / safeR) };
  } else {
    const k = settings.weekendQuota;
    weekend = { min: k, max: k };
    weekday = { min: total.min - k, max: total.max - k };
  }

  return {
    input,
    settings,
    nights,
    N,
    day,
    isWeekend,
    required,
    dateIndex,
    ras: input.ras,
    R,
    raIndex,
    pref,
    avail,
    locked,
    lockedSet,
    lockedTotal,
    lockedWk,
    lockedWd,
    topsWk,
    topsWd,
    T,
    W,
    D,
    total,
    weekend,
    weekday,
    minGap: settings.minGapDays,
    unknownRefs,
  };
}

/**
 * Largest number of nights from `candidates` (sorted night indexes) that can be
 * worked with at least `gap` days between any two. Earliest-first greedy is optimal.
 */
export function maxGapFit(m: Model, candidates: number[], gap: number): number {
  let count = 0;
  let last = -Infinity;
  for (const n of candidates) {
    const d = m.day[n]!;
    if (d - last >= gap) {
      count++;
      last = d;
    }
  }
  return count;
}

export function availableNights(m: Model, r: number, filter?: (n: number) => boolean): number[] {
  const out: number[] = [];
  for (let n = 0; n < m.N; n++) {
    if (!m.avail[r * m.N + n] && !m.lockedSet[r * m.N + n]) continue;
    if (filter && !filter(n)) continue;
    out.push(n);
  }
  return out;
}
