/**
 * Local search with simulated annealing (spec section 5.3).
 *
 * Moves (all keep every hard rule):
 *  - swap: A's night X ↔ B's night Y (usually weekend-for-weekend / weekday-for-weekday)
 *  - targeted swap: A takes one of their top picks Y from B, B takes one of A's non-top nights
 *  - chain: A gives X to B, B gives Y to C, C gives Z to A
 *  - transfer: A gives X to B (moves an extra shift between RAs; counts must stay in bounds)
 */
import { PREF_BACKUP, PREF_TOP, type Model } from './model.js';
import type { Rng } from './rng.js';
import type { ScheduleState } from './state.js';

type Change = { n: number; from: number; to: number };

export type ImproveResult = { best: number[][]; bestScore: number; moves: number };

export function improve(st: ScheduleState, rng: Rng): ImproveResult {
  const m = st.m;
  const ls = m.settings.localSearch;
  const hasExtras = m.total.max > m.total.min;
  const pinnedMin = new Int32Array(m.R);
  for (const id of m.settings.extraShiftPins) {
    const r = m.raIndex.get(id);
    if (r !== undefined) pinnedMin[r] = hasExtras ? st.count(r) : 0;
  }

  // Desirable nights per RA (top picks first, then backups), for targeted moves.
  const wanted: number[][] = Array.from({ length: m.R }, () => []);
  const wantedBackup: number[][] = Array.from({ length: m.R }, () => []);
  for (let r = 0; r < m.R; r++) {
    for (let n = 0; n < m.N; n++) {
      const p = m.pref[r * m.N + n];
      if (p === PREF_TOP) wanted[r]!.push(n);
      else if (p === PREF_BACKUP) wantedBackup[r]!.push(n);
    }
  }

  let current = st.initScore();
  let bestScore = current;
  let best = st.snapshot();
  let temp = ls.initialTemperature;
  let sinceBest = 0;
  let moves = 0;
  if (m.R < 2 || m.N < 2) return { best, bestScore, moves };

  const movable = (r: number, n: number) => !m.lockedSet[r * m.N + n];

  const randomSlot = (): { n: number; r: number } | null => {
    const n = rng.int(m.N);
    const ras = st.nightRas[n]!;
    if (ras.length === 0) return null;
    const r = ras[rng.int(ras.length)]!;
    return movable(r, n) ? { n, r } : null;
  };

  const apply = (changes: Change[]): boolean => {
    // Pre-checks: nothing locked moves, nobody ends up twice on a night.
    for (const c of changes) {
      if (c.from === c.to || !movable(c.from, c.n) || !st.occ[c.from * m.N + c.n]) return false;
      if (!m.avail[c.to * m.N + c.n]) return false;
    }
    for (const c of changes) st.remove(c.from, c.n);
    let ok = true;
    let applied = 0;
    for (const c of changes) {
      if (st.occ[c.to * m.N + c.n]) {
        ok = false;
        break;
      }
      st.add(c.to, c.n);
      applied++;
    }
    if (ok) {
      for (const c of changes) {
        if (!st.gapOk(c.to, c.n)) {
          ok = false;
          break;
        }
        for (const r of [c.from, c.to]) {
          const wk = st.cntWk[r]!;
          const wd = st.cntWd[r]!;
          if (wk < m.weekend.min || wk > m.weekend.max || wd < m.weekday.min || wd > m.weekday.max) ok = false;
          const t = wk + wd;
          if (t < m.total.min || t > m.total.max || t < pinnedMin[r]!) ok = false;
        }
        if (!ok) break;
      }
    }
    if (!ok) {
      for (let i = applied - 1; i >= 0; i--) st.remove(changes[i]!.to, changes[i]!.n);
      for (const c of changes) st.add(c.from, c.n);
    }
    return ok;
  };

  const undo = (changes: Change[]) => {
    for (const c of changes) st.remove(c.to, c.n);
    for (const c of changes) st.add(c.from, c.n);
  };

  const proposeTargeted = (): Change[] | null => {
    const a = rng.int(m.R);
    const pool = rng.next() < 0.8 ? wanted[a]! : wantedBackup[a]!;
    if (pool.length === 0) return null;
    const y = pool[rng.int(pool.length)]!;
    if (st.occ[a * m.N + y]) return null;
    const holders = st.nightRas[y]!.filter((r) => movable(r, y));
    if (holders.length === 0) return null;
    const b = holders[rng.int(holders.length)]!;
    // A gives up a night they like less, ideally of the same weekend type.
    const mine = st.raNights[a]!.filter((n) => movable(a, n) && m.pref[a * m.N + n] !== PREF_TOP);
    if (mine.length === 0) return null;
    const same = mine.filter((n) => m.isWeekend[n] === m.isWeekend[y]);
    const from = same.length > 0 && rng.next() < 0.9 ? same : mine;
    const x = from[rng.int(from.length)]!;
    return [
      { n: y, from: b, to: a },
      { n: x, from: a, to: b },
    ];
  };

  const proposeSwap = (weekendSafe: boolean): Change[] | null => {
    const s1 = randomSlot();
    const s2 = randomSlot();
    if (!s1 || !s2 || s1.r === s2.r || s1.n === s2.n) return null;
    if (weekendSafe && m.isWeekend[s1.n] !== m.isWeekend[s2.n]) return null;
    return [
      { n: s1.n, from: s1.r, to: s2.r },
      { n: s2.n, from: s2.r, to: s1.r },
    ];
  };

  const proposeChain = (): Change[] | null => {
    const s1 = randomSlot();
    const s2 = randomSlot();
    const s3 = randomSlot();
    if (!s1 || !s2 || !s3) return null;
    if (s1.r === s2.r || s2.r === s3.r || s1.r === s3.r) return null;
    if (s1.n === s2.n || s2.n === s3.n || s1.n === s3.n) return null;
    return [
      { n: s1.n, from: s1.r, to: s2.r },
      { n: s2.n, from: s2.r, to: s3.r },
      { n: s3.n, from: s3.r, to: s1.r },
    ];
  };

  const proposeTransfer = (): Change[] | null => {
    if (!hasExtras && m.weekend.max === m.weekend.min && m.weekday.max === m.weekday.min) return null;
    const s = randomSlot();
    if (!s) return null;
    const b = rng.int(m.R);
    return b === s.r ? null : [{ n: s.n, from: s.r, to: b }];
  };

  while (sinceBest < ls.maxNoImprove && moves < ls.maxMoves) {
    moves++;
    sinceBest++;
    temp *= ls.coolingRate;
    const roll = rng.next();
    const changes =
      roll < 0.4
        ? proposeTargeted()
        : roll < 0.7
          ? proposeSwap(true)
          : roll < 0.8
            ? proposeSwap(false)
            : roll < 0.9
              ? proposeChain()
              : proposeTransfer();
    if (!changes || !apply(changes)) continue;

    const touched = new Set<number>();
    for (const c of changes) {
      touched.add(c.from);
      touched.add(c.to);
    }
    const saved = [...touched].map((r) => [r, st.local[r]!] as const);
    for (const r of touched) st.refresh(r);
    const next = st.score();
    const delta = next - current;
    if (delta >= 0 || (temp > 1e-9 && rng.next() < Math.exp(delta / temp))) {
      current = next;
      if (current > bestScore + 1e-9) {
        bestScore = current;
        best = st.snapshot();
        sinceBest = 0;
      }
    } else {
      undo(changes);
      for (const [r, v] of saved) {
        st.localSum += v - st.local[r]!;
        st.local[r] = v;
      }
    }
  }
  return { best, bestScore, moves };
}
