/**
 * Decides, for one run, how many weekend and weekday shifts each RA gets.
 *
 * Hard rules: every RA works ⌊T/R⌋ or ⌈T/R⌉ shifts and ⌊W/R⌋ or ⌈W/R⌉ weekend
 * shifts (or exactly the fixed number). We also keep weekday shifts even
 * (⌊D/R⌋ or ⌈D/R⌉), which is what "give extra weekday and extra weekend shifts
 * to different RAs" works out to. With a = W mod R and c = D mod R:
 *   - if a + c < R nobody may get both extras (they would exceed ⌈T/R⌉);
 *   - if a + c ≥ R exactly a + c − R RAs get both, and everyone gets at least one.
 *
 * Who gets an extra: pinned RAs and RAs whose admin locks require it first,
 * then RAs with more top picks of that kind, plus seeded random noise so
 * different runs try different people (the best resulting schedule wins).
 */
import { availableNights, maxGapFit, type Model } from './model.js';
import type { Rng } from './rng.js';

export type Quotas = {
  weekend: Int32Array;
  weekday: Int32Array;
};

export type QuotaCapacity = {
  /** Max weekend / weekday / total shifts each RA could physically work (gap + availability). */
  wk: Int32Array;
  wd: Int32Array;
  all: Int32Array;
};

export function computeCapacity(m: Model): QuotaCapacity {
  const wk = new Int32Array(m.R);
  const wd = new Int32Array(m.R);
  const all = new Int32Array(m.R);
  for (let r = 0; r < m.R; r++) {
    wk[r] = maxGapFit(m, availableNights(m, r, (n) => m.isWeekend[n] === 1), m.minGap);
    wd[r] = maxGapFit(m, availableNights(m, r, (n) => m.isWeekend[n] === 0), m.minGap);
    all[r] = maxGapFit(m, availableNights(m, r), m.minGap);
  }
  return { wk, wd, all };
}

const BIG = 1e6;

export function chooseQuotas(m: Model, cap: QuotaCapacity, rng: Rng, noise: number): Quotas | null {
  const R = m.R;
  const weekend = new Int32Array(R);
  const weekday = new Int32Array(R);
  const pins = new Set(m.settings.extraShiftPins.map((id) => m.raIndex.get(id)).filter((r) => r !== undefined));
  const jitter = () => rng.next() * noise;

  if (m.settings.weekendQuota !== 'auto') {
    const k = m.settings.weekendQuota;
    const tf = m.total.min;
    const b = m.T - tf * R; // RAs with an extra shift
    const score = Array.from({ length: R }, (_, r) => {
      let s = m.topsWd[r]! + m.topsWk[r]! + jitter();
      if (m.lockedTotal[r]! > tf || m.lockedWd[r]! > tf - k) s += BIG * 10;
      if (pins.has(r)) s += BIG;
      if (cap.all[r]! < tf + 1) s -= BIG;
      return s;
    });
    const order = argsortDesc(score);
    for (let i = 0; i < R; i++) {
      const r = order[i]!;
      weekend[r] = k;
      weekday[r] = tf - k + (i < b ? 1 : 0);
    }
    return checkLocks(m, weekend, weekday) ? { weekend, weekday } : null;
  }

  const wf = m.weekend.min;
  const df = m.weekday.min;
  const a = m.W - wf * R;
  const c = m.D - df * R;
  const carry = a + c >= R && R > 0;
  const mustW = (r: number) => m.lockedWk[r]! > wf;
  const mustD = (r: number) => m.lockedWd[r]! > df;
  const canW = (r: number) => cap.wk[r]! >= wf + 1;
  const canD = (r: number) => cap.wd[r]! >= df + 1;
  // Preference for weekend extra over weekday extra.
  const lean = (r: number) => m.topsWk[r]! - m.topsWd[r]! + jitter() - jitter();

  const inW = new Uint8Array(R);
  const inD = new Uint8Array(R);

  if (!carry) {
    // b = a + c RAs get exactly one extra each.
    const b = a + c;
    const xScore = Array.from({ length: R }, (_, r) => {
      let s = m.topsWk[r]! + m.topsWd[r]! + jitter();
      if (mustW(r) || mustD(r)) s += BIG * 10;
      if (pins.has(r)) s += BIG;
      if (!canW(r) && !canD(r)) s -= BIG;
      return s;
    });
    const X = argsortDesc(xScore).slice(0, b);
    // Within X: a get weekend extra.
    const wScore = X.map((r) => {
      let s = lean(r);
      if (mustW(r)) s += BIG * 10;
      if (mustD(r)) s -= BIG * 10;
      if (!canW(r)) s -= BIG;
      if (!canD(r)) s += BIG;
      return s;
    });
    const orderX = argsortDesc(wScore).map((i) => X[i]!);
    orderX.forEach((r, i) => {
      if (i < a) inW[r] = 1;
      else inD[r] = 1;
    });
  } else {
    // b = a + c − R RAs get both extras; everyone else gets exactly one.
    const b = a + c - R;
    const xScore = Array.from({ length: R }, (_, r) => {
      let s = m.topsWk[r]! + m.topsWd[r]! + jitter();
      if (mustW(r) && mustD(r)) s += BIG * 10;
      if (pins.has(r)) s += BIG;
      if (!canW(r) || !canD(r)) s -= BIG;
      return s;
    });
    const order = argsortDesc(xScore);
    const X = order.slice(0, b);
    const rest = order.slice(b);
    for (const r of X) {
      inW[r] = 1;
      inD[r] = 1;
    }
    const wNeeded = a - b;
    const wScore = rest.map((r) => {
      let s = lean(r);
      if (mustW(r)) s += BIG * 10;
      if (mustD(r)) s -= BIG * 10;
      if (!canW(r)) s -= BIG;
      if (!canD(r)) s += BIG;
      return s;
    });
    const orderRest = argsortDesc(wScore).map((i) => rest[i]!);
    orderRest.forEach((r, i) => {
      if (i < wNeeded) inW[r] = 1;
      else inD[r] = 1;
    });
  }

  for (let r = 0; r < R; r++) {
    weekend[r] = wf + inW[r]!;
    weekday[r] = df + inD[r]!;
  }
  return checkLocks(m, weekend, weekday) ? { weekend, weekday } : null;
}

function checkLocks(m: Model, weekend: Int32Array, weekday: Int32Array): boolean {
  for (let r = 0; r < m.R; r++) {
    if (m.lockedWk[r]! > weekend[r]! || m.lockedWd[r]! > weekday[r]!) return false;
  }
  return true;
}

function argsortDesc(score: number[]): number[] {
  return score.map((_, i) => i).sort((x, y) => score[y]! - score[x]! || x - y);
}
