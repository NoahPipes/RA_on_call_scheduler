/**
 * Construction: randomized "hardest nights first" greedy with limited
 * backtracking (spec section 5.2).
 */
import { PREF_BACKUP, PREF_TOP, type Model } from './model.js';
import type { Quotas } from './quotas.js';
import type { Rng } from './rng.js';
import { ScheduleState } from './state.js';

type Frame = { n: number; cands: number[]; idx: number };

export function construct(m: Model, q: Quotas, rng: Rng): ScheduleState | null {
  const st = new ScheduleState(m, q);
  const cs = m.settings.construction;

  // Admin locks go in first and never move.
  for (let n = 0; n < m.N; n++) {
    for (const r of m.locked[n]!) {
      if (!st.gapOk(r, n)) return null;
      st.add(r, n);
    }
  }
  for (let r = 0; r < m.R; r++) {
    if (st.cntWk[r]! > q.weekend[r]! || st.cntWd[r]! > q.weekday[r]!) return null;
  }

  const noise = new Float64Array(m.N);
  for (let n = 0; n < m.N; n++) noise[n] = rng.next() * cs.noise;

  const basicEligible = (r: number, n: number): boolean => {
    const i = r * m.N + n;
    if (!m.avail[i] || st.occ[i]) return false;
    if (m.isWeekend[n] ? st.cntWk[r]! >= q.weekend[r]! : st.cntWd[r]! >= q.weekday[r]!) return false;
    return st.gapOk(r, n);
  };

  const isOpen = (n: number) => st.nightRas[n]!.length < m.required[n]!;

  /** Can RA r still reach their quotas using open nights? (necessary condition) */
  const quotaReachable = (r: number): boolean => {
    const needWk = q.weekend[r]! - st.cntWk[r]!;
    const needWd = q.weekday[r]! - st.cntWd[r]!;
    if (needWk <= 0 && needWd <= 0) return true;
    let fitWk = 0;
    let fitWd = 0;
    let fitAll = 0;
    let lastWk = -Infinity;
    let lastWd = -Infinity;
    let lastAll = -Infinity;
    const gap = m.minGap;
    for (let n = 0; n < m.N; n++) {
      const i = r * m.N + n;
      if (!m.avail[i] || st.occ[i] || !isOpen(n) || !st.gapOk(r, n)) continue;
      const d = m.day[n]!;
      if (m.isWeekend[n]) {
        if (d - lastWk >= gap) {
          fitWk++;
          lastWk = d;
        }
      } else if (d - lastWd >= gap) {
        fitWd++;
        lastWd = d;
      }
      if (d - lastAll >= gap) {
        fitAll++;
        lastAll = d;
      }
    }
    return fitWk >= needWk && fitWd >= needWd && fitAll >= Math.max(0, needWk) + Math.max(0, needWd);
  };

  const remainingOptions = (r: number): number => {
    let c = 0;
    for (let n = 0; n < m.N; n++) if (isOpen(n) && basicEligible(r, n)) c++;
    return c;
  };

  const pickNight = (): number => {
    let best = -1;
    let bestD = -Infinity;
    for (let n = 0; n < m.N; n++) {
      const open = m.required[n]! - st.nightRas[n]!.length;
      if (open <= 0) continue;
      let eligible = 0;
      let tops = 0;
      for (let r = 0; r < m.R; r++) {
        if (!basicEligible(r, n)) continue;
        eligible++;
        if (m.pref[r * m.N + n] === PREF_TOP) tops++;
      }
      const d =
        eligible < open
          ? Infinity
          : cs.topScarcityWeight / (1 + tops) +
            (cs.eligibilityWeight * open) / eligible +
            (m.isWeekend[n] ? cs.weekendBump : 0) +
            noise[n]!;
      if (d > bestD) {
        bestD = d;
        best = n;
        if (d === Infinity) break;
      }
    }
    return best;
  };

  const candidates = (n: number): number[] => {
    const list: { r: number; k: number[] }[] = [];
    for (let r = 0; r < m.R; r++) {
      if (!basicEligible(r, n)) continue;
      st.add(r, n);
      const ok = quotaReachable(r);
      st.remove(r, n);
      if (!ok) continue;
      const p = m.pref[r * m.N + n];
      const rank = p === PREF_TOP ? 0 : p === PREF_BACKUP ? 1 : 2;
      list.push({ r, k: [rank, st.tops[r]!, remainingOptions(r), rng.next()] });
    }
    list.sort((a, b) => a.k[0]! - b.k[0]! || a.k[1]! - b.k[1]! || a.k[2]! - b.k[2]! || a.k[3]! - b.k[3]!);
    return list.map((x) => x.r);
  };

  const frames: Frame[] = [];
  let backtracks = 0;
  for (;;) {
    const n = pickNight();
    if (n < 0) return st; // every slot filled
    const cands = candidates(n);
    if (cands.length > 0) {
      frames.push({ n, cands, idx: 0 });
      st.add(cands[0]!, n);
      continue;
    }
    // Dead end: undo recent choices and try the next candidate.
    for (;;) {
      const f = frames[frames.length - 1];
      if (!f || backtracks >= cs.backtrackLimit) return null;
      st.remove(f.cands[f.idx]!, f.n);
      backtracks++;
      f.idx++;
      if (f.idx < f.cands.length) {
        st.add(f.cands[f.idx]!, f.n);
        break;
      }
      frames.pop();
    }
  }
}
