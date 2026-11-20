/** Mutable schedule used while building and improving one run. Internal. */
import { PREF_BACKUP, PREF_TOP, type Model } from './model.js';
import type { Quotas } from './quotas.js';
import { countTightPairs, fairnessPenalty, isClumped, raLocalScore } from './score.js';
import type { Assignments } from './types.js';

export class ScheduleState {
  readonly m: Model;
  readonly q: Quotas;
  /** RA indexes on each night. */
  readonly nightRas: number[][];
  /** Sorted night indexes for each RA. */
  readonly raNights: number[][];
  readonly occ: Uint8Array;
  readonly cntWk: Int32Array;
  readonly cntWd: Int32Array;
  readonly tops: Int32Array;
  /** Cached raLocalScore per RA (valid after initScore()). */
  readonly local: Float64Array;
  localSum = 0;

  constructor(m: Model, q: Quotas) {
    this.m = m;
    this.q = q;
    this.nightRas = Array.from({ length: m.N }, () => []);
    this.raNights = Array.from({ length: m.R }, () => []);
    this.occ = new Uint8Array(m.R * m.N);
    this.cntWk = new Int32Array(m.R);
    this.cntWd = new Int32Array(m.R);
    this.tops = new Int32Array(m.R);
    this.local = new Float64Array(m.R);
  }

  count(r: number): number {
    return this.cntWk[r]! + this.cntWd[r]!;
  }

  /** True if RA r working night n keeps the minimum gap to r's other nights (n itself ignored). */
  gapOk(r: number, n: number): boolean {
    const { day, N, minGap } = this.m;
    const d = day[n]!;
    const base = r * N;
    for (let k = n - 1; k >= 0 && d - day[k]! < minGap; k--) if (this.occ[base + k]) return false;
    for (let k = n + 1; k < N && day[k]! - d < minGap; k++) if (this.occ[base + k]) return false;
    return true;
  }

  add(r: number, n: number): void {
    const i = r * this.m.N + n;
    if (this.occ[i]) throw new Error('internal: double add');
    this.occ[i] = 1;
    this.nightRas[n]!.push(r);
    const list = this.raNights[r]!;
    let pos = list.length;
    while (pos > 0 && list[pos - 1]! > n) pos--;
    list.splice(pos, 0, n);
    if (this.m.isWeekend[n]) this.cntWk[r]!++;
    else this.cntWd[r]!++;
    if (this.m.pref[i] === PREF_TOP) this.tops[r]!++;
  }

  remove(r: number, n: number): void {
    const i = r * this.m.N + n;
    if (!this.occ[i]) throw new Error('internal: remove of missing assignment');
    this.occ[i] = 0;
    const ras = this.nightRas[n]!;
    ras.splice(ras.indexOf(r), 1);
    const list = this.raNights[r]!;
    list.splice(list.indexOf(n), 1);
    if (this.m.isWeekend[n]) this.cntWk[r]!--;
    else this.cntWd[r]!--;
    if (this.m.pref[i] === PREF_TOP) this.tops[r]!--;
  }

  computeLocal(r: number): number {
    const m = this.m;
    const w = m.settings.weights;
    let backups = 0;
    let neutrals = 0;
    const days: number[] = [];
    for (const n of this.raNights[r]!) {
      days.push(m.day[n]!);
      const p = m.pref[r * m.N + n];
      if (p === PREF_BACKUP) backups++;
      else if (p !== PREF_TOP) neutrals++;
    }
    return raLocalScore(
      {
        tops: this.tops[r]!,
        backups,
        neutrals,
        tightPairs: countTightPairs(days, w.tightSpacingDays),
        clumped: isClumped(days, w.clumpWindowDays, w.clumpMinShifts),
      },
      w,
    );
  }

  initScore(): number {
    this.localSum = 0;
    for (let r = 0; r < this.m.R; r++) {
      this.local[r] = this.computeLocal(r);
      this.localSum += this.local[r]!;
    }
    return this.score();
  }

  /** Recompute the cached local score of one RA after a change. */
  refresh(r: number): void {
    const v = this.computeLocal(r);
    this.localSum += v - this.local[r]!;
    this.local[r] = v;
  }

  score(): number {
    return this.localSum + fairnessPenalty(this.tops, this.m.settings.weights);
  }

  snapshot(): number[][] {
    return this.nightRas.map((a) => [...a]);
  }

  toAssignments(snapshot: number[][] = this.nightRas): Assignments {
    const out: Assignments = {};
    snapshot.forEach((ras, n) => {
      out[this.m.nights[n]!.date] = ras.map((r) => this.m.ras[r]!.id).sort();
    });
    return out;
  }
}
