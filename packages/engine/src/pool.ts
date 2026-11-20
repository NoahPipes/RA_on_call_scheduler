/**
 * Pool of distinct schedules (spec section 5.5). A schedule is kept only if it
 * differs on at least `minFraction` of nights from every kept schedule that
 * scores at least as well. Adding a better schedule evicts worse ones that are
 * too similar to it, so that rule holds for the whole pool at all times.
 */

export type PoolEntry<T> = {
  /** One entry per night: canonical key of the RAs on that night. */
  sig: Int32Array;
  score: number;
  data: T;
};

export function nightsDiffering(a: Int32Array, b: Int32Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}

export class SchedulePool<T> {
  readonly entries: PoolEntry<T>[] = []; // sorted best first
  private readonly minDiff: number;

  constructor(
    readonly nights: number,
    minFraction: number,
    readonly maxSize: number,
  ) {
    // "at least 10% of nights": diff / nights ≥ fraction. Always require ≥ 1.
    this.minDiff = Math.max(1, Math.ceil(minFraction * nights - 1e-9));
  }

  /** Returns true if the schedule was added. */
  offer(sig: Int32Array, score: number, data: T): boolean {
    for (const e of this.entries) {
      if (e.score < score) break;
      if (nightsDiffering(e.sig, sig) < this.minDiff) return false;
    }
    // Evict worse schedules that are too close to the new one.
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i]!;
      if (e.score >= score) break;
      if (nightsDiffering(e.sig, sig) < this.minDiff) this.entries.splice(i, 1);
    }
    let pos = this.entries.length;
    while (pos > 0 && this.entries[pos - 1]!.score < score) pos--;
    this.entries.splice(pos, 0, { sig, score, data });
    if (this.entries.length > this.maxSize) this.entries.length = this.maxSize;
    return pos < this.maxSize;
  }

  get size(): number {
    return this.entries.length;
  }
}

/**
 * Canonical per-night signature: for single-RA nights the RA index, for
 * multi-RA nights a hash of the sorted indexes.
 */
export function signature(nightRas: number[][]): Int32Array {
  const sig = new Int32Array(nightRas.length);
  nightRas.forEach((ras, n) => {
    if (ras.length === 1) sig[n] = ras[0]!;
    else {
      let h = 0x811c9dc5;
      for (const r of [...ras].sort((x, y) => x - y)) h = Math.imul(h ^ (r + 1), 0x01000193);
      sig[n] = h | 0x40000000; // can't collide with a plain RA index
    }
  });
  return sig;
}
