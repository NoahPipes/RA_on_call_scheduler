/**
 * Strict validator (spec section 10.1). Deliberately independent of how
 * schedules are built: it reads only the EngineInput and the assignments and
 * lists every broken hard rule. Used on every generated schedule, in every
 * test, and for live warnings during manual admin edits.
 */
import { dayNumber, formatDate } from './dates.js';
import type { Assignments, EngineInput, Violation } from './types.js';

export function validate(input: EngineInput, assignments: Assignments): Violation[] {
  const v: Violation[] = [];
  const { nights, ras, settings } = input;
  const raById = new Map(ras.map((r) => [r.id, r]));
  const nightByDate = new Map(nights.map((n) => [n.date, n]));
  const nameOf = (id: string) => raById.get(id)?.name ?? id;

  for (const date of Object.keys(assignments)) {
    if (!nightByDate.has(date)) {
      v.push({ rule: 'unknown_night', date, message: `${date} is not a night in this term but has RAs assigned.` });
    }
  }

  const shifts = new Map<string, { date: string; day: number; weekend: boolean }[]>();
  for (const ra of ras) shifts.set(ra.id, []);

  for (const night of nights) {
    const ids = assignments[night.date] ?? [];
    const label = formatDate(night.date);
    // 1. Coverage
    if (ids.length !== night.required) {
      v.push({
        rule: 'coverage',
        date: night.date,
        message: `${label} has ${ids.length} RA(s) but needs ${night.required}.`,
      });
    }
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) {
        v.push({ rule: 'duplicate_ra', date: night.date, raId: id, message: `${nameOf(id)} is listed twice on ${label}.` });
        continue;
      }
      seen.add(id);
      const ra = raById.get(id);
      if (!ra) {
        v.push({ rule: 'unknown_ra', date: night.date, raId: id, message: `Unknown RA ${id} on ${label}.` });
        continue;
      }
      shifts.get(id)!.push({ date: night.date, day: dayNumber(night.date), weekend: night.isWeekend });
      // 5. Blackouts
      if (ra.blackout.includes(night.date)) {
        v.push({ rule: 'blackout', date: night.date, raId: id, message: `${ra.name} is scheduled on blackout day ${label}.` });
      }
      // 6. Admin forbids
      if (night.forbiddenRaIds.includes(id)) {
        v.push({ rule: 'forbidden', date: night.date, raId: id, message: `${ra.name} is forbidden from ${label}.` });
      }
    }
    // 6. Admin locks
    for (const id of night.lockedRaIds) {
      if (!seen.has(id)) {
        v.push({ rule: 'lock', date: night.date, raId: id, message: `${nameOf(id)} is locked to ${label} but not scheduled.` });
      }
    }
  }

  const R = ras.length;
  if (R === 0) return v;
  let T = 0;
  let W = 0;
  for (const n of nights) {
    T += n.required;
    if (n.isWeekend) W += n.required;
  }
  const tMin = Math.floor(T / R);
  const tMax = Math.ceil(T / R);
  const wMin = settings.weekendQuota === 'auto' ? Math.floor(W / R) : settings.weekendQuota;
  const wMax = settings.weekendQuota === 'auto' ? Math.ceil(W / R) : settings.weekendQuota;

  for (const ra of ras) {
    const list = shifts.get(ra.id)!.sort((a, b) => a.day - b.day);
    // 2. Even load
    if (list.length < tMin || list.length > tMax) {
      v.push({
        rule: 'even_load',
        raId: ra.id,
        message: `${ra.name} has ${list.length} shifts; every RA must have ${tMin === tMax ? tMin : `${tMin} or ${tMax}`}.`,
      });
    }
    // 3. Even weekends
    const wk = list.filter((s) => s.weekend).length;
    if (wk < wMin || wk > wMax) {
      v.push({
        rule: 'even_weekends',
        raId: ra.id,
        message: `${ra.name} has ${wk} weekend nights; every RA must have ${wMin === wMax ? wMin : `${wMin} or ${wMax}`}.`,
      });
    }
    // 4. Minimum gap
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1]!;
      const b = list[i]!;
      if (b.day - a.day < settings.minGapDays) {
        v.push({
          rule: 'min_gap',
          raId: ra.id,
          date: b.date,
          message: `${ra.name} works ${formatDate(a.date)} and ${formatDate(b.date)}, closer than ${settings.minGapDays} days apart.`,
        });
      }
    }
  }
  return v;
}
