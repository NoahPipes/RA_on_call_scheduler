/**
 * Simple random-input builder for tests (the realistic persona-based
 * simulator is packages/sim, phase 2).
 */
import { addDays, buildNights, createRng, defaultTermSettings, withDefaults } from '../src/index.js';
import type { DeepPartial, EngineInput, EngineSettings, NightOverride, RaInput } from '../src/index.js';

export type FixtureOptions = {
  ras: number;
  weeks?: number;
  extraDays?: number;
  start?: string;
  seed?: number;
  blackoutMin?: number;
  blackoutMax?: number;
  overrides?: NightOverride[];
  excluded?: string[];
  settings?: DeepPartial<EngineSettings>;
};

/** Monday Aug 24 2026. */
export const DEFAULT_START = '2026-08-24';

export function makeInput(o: FixtureOptions): EngineInput {
  const start = o.start ?? DEFAULT_START;
  const days = (o.weeks ?? 16) * 7 + (o.extraDays ?? 0);
  const term = { ...defaultTermSettings(start, addDays(start, days - 1)), excludedDates: o.excluded ?? [] };
  const nights = buildNights(term, o.overrides ?? []);
  const rng = createRng(o.seed ?? 7);
  const T = nights.reduce((s, n) => s + n.required, 0);
  const W = nights.filter((n) => n.isWeekend).reduce((s, n) => s + n.required, 0);
  const P = Math.ceil(T / o.ras);
  const wkQuota = Math.ceil(W / o.ras);
  const weekendDates = nights.filter((n) => n.isWeekend).map((n) => n.date);
  const weekdayDates = nights.filter((n) => !n.isWeekend).map((n) => n.date);
  const ras: RaInput[] = [];
  for (let i = 0; i < o.ras; i++) {
    const used = new Set<string>();
    const take = (from: string[], k: number) => {
      const pool = rng.shuffle(from.filter((d) => !used.has(d)));
      const out = pool.slice(0, k);
      out.forEach((d) => used.add(d));
      return out;
    };
    const bMin = o.blackoutMin ?? 10;
    const bMax = o.blackoutMax ?? 20;
    const blackout = take([...weekendDates, ...weekdayDates], bMin + rng.int(bMax - bMin + 1));
    const top = [...take(weekendDates, Math.min(wkQuota, P)), ...take(weekdayDates, Math.max(0, P - wkQuota))];
    const backup = [...take(weekendDates, Math.min(wkQuota, P)), ...take(weekdayDates, Math.max(0, P - wkQuota))];
    ras.push({ id: `ra${i + 1}`, name: `RA ${i + 1}`, top, backup, blackout, rules: [] });
  }
  return { nights, ras, settings: withDefaults({ timeBudgetMs: 5_000, maxRuns: 200, ...o.settings }) };
}
