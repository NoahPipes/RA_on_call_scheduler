/**
 * Pre-flight feasibility check (spec section 3). Runs before generating and
 * returns plain-English problems the admin can act on.
 */
import { formatDate } from './dates.js';
import { compileModel, PREF_BLACKOUT, type Model } from './model.js';
import { computeCapacity } from './quotas.js';
import type { EngineInput, FeasibilityReport } from './types.js';

export function preflight(input: EngineInput): FeasibilityReport {
  return preflightModel(compileModel(input));
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function preflightModel(m: Model): FeasibilityReport {
  const problems: string[] = [...m.unknownRefs];
  const warnings: string[] = [];
  const s = m.settings;
  const name = (r: number) => m.ras[r]!.name;

  if (m.R === 0) problems.push('There are no active RAs in this term.');
  if (m.N === 0) problems.push('There are no nights to schedule (check the date range and excluded nights).');
  if (!Number.isInteger(s.minGapDays) || s.minGapDays < 1) {
    problems.push(`Minimum days between shifts must be a whole number ≥ 1 (got ${s.minGapDays}).`);
  }
  for (let n = 0; n < m.N; n++) {
    if (!Number.isInteger(m.required[n]) || m.required[n]! < 1) {
      problems.push(`${formatDate(m.nights[n]!.date)} has an invalid RA count (${m.required[n]}).`);
    }
  }
  if (problems.length > 0) return { ok: false, problems, warnings };

  // 1. Fixed weekend count must add up exactly.
  if (s.weekendQuota !== 'auto') {
    const k = s.weekendQuota;
    if (!Number.isInteger(k) || k < 0) {
      problems.push(`Weekend nights per RA must be "auto" or a whole number (got ${k}).`);
    } else if (k * m.R !== m.W) {
      problems.push(
        `Fixed weekend count doesn't add up: ${k} per RA × ${plural(m.R, 'RA')} = ${k * m.R}, ` +
          `but there are ${plural(m.W, 'weekend slot')}. Set weekend nights per RA to "auto" or change the count.`,
      );
    } else if (k > m.total.min) {
      problems.push(`Fixed weekend count (${k}) is more than the shifts each RA works (${m.total.min}).`);
    }
  }

  // 2. Nights with too few available RAs; lock sanity.
  for (let n = 0; n < m.N; n++) {
    const date = formatDate(m.nights[n]!.date);
    let available = 0;
    let blackedOut = 0;
    for (let r = 0; r < m.R; r++) {
      if (m.avail[r * m.N + n] || m.lockedSet[r * m.N + n]) available++;
      if (m.pref[r * m.N + n] === PREF_BLACKOUT) blackedOut++;
    }
    const req = m.required[n]!;
    if (available < req) {
      problems.push(
        `${date} needs ${plural(req, 'RA')} but only ${available} ${available === 1 ? 'is' : 'are'} available ` +
          `(${blackedOut} blacked it out${m.nights[n]!.forbiddenRaIds.length ? ', some are forbidden by admin' : ''}).`,
      );
    }
    if (m.locked[n]!.length > req) {
      problems.push(`${date} has ${m.locked[n]!.length} RAs locked in but only needs ${req}.`);
    }
    for (const r of m.locked[n]!) {
      if (m.pref[r * m.N + n] === PREF_BLACKOUT) {
        problems.push(`${name(r)} is locked to ${date} but marked it as a blackout day.`);
      }
      if (m.nights[n]!.forbiddenRaIds.includes(m.ras[r]!.id)) {
        problems.push(`${name(r)} is both locked to and forbidden from ${date}.`);
      }
    }
  }

  // Locks per RA: spacing and counts.
  for (let r = 0; r < m.R; r++) {
    const lockedNights: number[] = [];
    for (let n = 0; n < m.N; n++) if (m.lockedSet[r * m.N + n]) lockedNights.push(n);
    for (let i = 1; i < lockedNights.length; i++) {
      const a = lockedNights[i - 1]!;
      const b = lockedNights[i]!;
      if (m.day[b]! - m.day[a]! < m.minGap) {
        problems.push(
          `${name(r)} is locked to ${formatDate(m.nights[a]!.date)} and ${formatDate(m.nights[b]!.date)}, ` +
            `which breaks the ${m.minGap}-day minimum gap.`,
        );
      }
    }
    if (m.lockedTotal[r]! > m.total.max) {
      problems.push(`${name(r)} is locked to ${m.lockedTotal[r]} nights but each RA works at most ${m.total.max}.`);
    }
    if (m.lockedWk[r]! > m.weekend.max) {
      problems.push(`${name(r)} is locked to ${m.lockedWk[r]} weekend nights but the weekend quota is ${m.weekend.max}.`);
    }
    if (m.lockedWd[r]! > m.weekday.max) {
      problems.push(`${name(r)} is locked to ${m.lockedWd[r]} weeknights but the weeknight quota is ${m.weekday.max}.`);
    }
  }

  // 5. Shift count vs the gap rule across the whole range.
  const allNights = Array.from({ length: m.N }, (_, n) => n);
  let globalFit = 0;
  {
    let last = -Infinity;
    for (const n of allNights) {
      if (m.day[n]! - last >= m.minGap) {
        globalFit++;
        last = m.day[n]!;
      }
    }
  }
  if (globalFit < m.total.min) {
    problems.push(
      `Each RA needs ${m.total.min} shifts, but with a ${m.minGap}-day minimum gap only ${globalFit} fit in the date range. ` +
        `Add RAs, shorten the range, or lower the minimum gap.`,
    );
  }

  // 3 + 4. Per-RA capacity.
  const cap = computeCapacity(m);
  let canExtraTotal = 0;
  let canExtraWk = 0;
  let canExtraWd = 0;
  for (let r = 0; r < m.R; r++) {
    const minWk = Math.max(m.weekend.min, m.lockedWk[r]!);
    const minWd = Math.max(m.weekday.min, m.lockedWd[r]!);
    if (cap.all[r]! < m.total.min) {
      problems.push(
        `${name(r)} can work at most ${plural(cap.all[r]!, 'night')} given their blackouts and the ${m.minGap}-day gap, ` +
          `but needs ${m.total.min}.`,
      );
    } else {
      if (cap.wk[r]! < minWk) {
        problems.push(
          `${name(r)} has too few open weekend nights: can work at most ${cap.wk[r]} but needs ${minWk}.`,
        );
      }
      if (cap.wd[r]! < minWd) {
        problems.push(`${name(r)} has too few open weeknights: can work at most ${cap.wd[r]} but needs ${minWd}.`);
      }
    }
    if (cap.all[r]! >= m.total.max) canExtraTotal++;
    if (cap.wk[r]! >= m.weekend.max) canExtraWk++;
    if (cap.wd[r]! >= m.weekday.max) canExtraWd++;
  }
  const extraTotal = m.T - m.total.min * m.R;
  const extraWk = m.W - m.weekend.min * m.R;
  const extraWd = m.D - m.weekday.min * m.R;
  if (extraTotal > 0 && canExtraTotal < extraTotal) {
    problems.push(`${plural(extraTotal, 'RA')} must work an extra shift, but only ${canExtraTotal} can fit one.`);
  }
  if (extraWk > 0 && canExtraWk < extraWk) {
    problems.push(`${plural(extraWk, 'RA')} must work an extra weekend night, but only ${canExtraWk} can fit one.`);
  }
  if (extraWd > 0 && canExtraWd < extraWd) {
    problems.push(`${plural(extraWd, 'RA')} must work an extra weeknight, but only ${canExtraWd} can fit one.`);
  }

  for (const id of s.extraShiftPins) {
    if (!m.raIndex.has(id)) warnings.push(`Extra-shift pin refers to an unknown RA (${id}); ignored.`);
  }
  if (extraTotal === 0 && s.extraShiftPins.length > 0) {
    warnings.push('Shifts divide evenly, so the extra-shift pins have no effect.');
  } else if (s.extraShiftPins.length > extraTotal) {
    warnings.push(`${s.extraShiftPins.length} RAs are pinned for an extra shift but only ${extraTotal} extra shifts exist.`);
  }

  return { ok: problems.length === 0, problems, warnings };
}
