/**
 * Personas (spec 10.2) shape each fake RA's *personal* desire for each night.
 * The simulator then blends that with a shared popularity profile according to
 * the contention slider.
 */
import { weekdayOf, type Night, type Rng, type Weekday } from '@ra/engine';

export const PERSONAS = ['weekday_regular', 'early_bird', 'late_finisher', 'buddy', 'spreader', 'no_preference'] as const;
export type Persona = (typeof PERSONAS)[number];

export const PERSONA_LABELS: Record<Persona, string> = {
  weekday_regular: 'Weekday regular',
  early_bird: 'Early bird',
  late_finisher: 'Late finisher',
  buddy: 'Buddy',
  spreader: 'Spreader',
  no_preference: 'No preference',
};

export type PersonaParams = {
  persona: Persona;
  favoriteWeekdays: Weekday[];
  /** Night index offsets → weight, for buddies (computed from the buddy's top picks). */
  buddyTopIdx?: number[];
  topPicks: number;
};

const LOW = 0.1;

/** Personal weight per night (mean roughly 1 for the nights a persona likes). */
export function personalWeights(nights: Night[], p: PersonaParams, rng: Rng): number[] {
  const N = nights.length;
  const w = new Array<number>(N).fill(1);
  switch (p.persona) {
    case 'weekday_regular': {
      const fav = new Set<number>(p.favoriteWeekdays);
      nights.forEach((n, i) => {
        const wd = weekdayOf(n.date);
        w[i] = fav.has(wd) ? 1 : LOW;
      });
      break;
    }
    case 'early_bird':
      for (let i = 0; i < N; i++) w[i] = i < N / 3 ? 1 : i < (2 * N) / 3 ? 0.2 : LOW;
      break;
    case 'late_finisher':
      for (let i = 0; i < N; i++) w[i] = i >= (2 * N) / 3 ? 1 : i >= N / 3 ? 0.2 : LOW;
      break;
    case 'buddy': {
      w.fill(LOW);
      for (const t of p.buddyTopIdx ?? []) {
        if (t + 1 < N) w[t + 1] = Math.max(w[t + 1]!, 1);
        if (t + 2 < N) w[t + 2] = Math.max(w[t + 2]!, 0.5);
      }
      break;
    }
    case 'spreader': {
      w.fill(LOW);
      const k = Math.max(1, p.topPicks);
      const spacing = N / k;
      for (let a = 0; a < k; a++) {
        const center = Math.round((a + 0.5) * spacing);
        for (let d = -2; d <= 2; d++) {
          const i = center + d;
          if (i >= 0 && i < N) w[i] = Math.max(w[i]!, Math.abs(d) <= 1 ? 1 : 0.4);
        }
      }
      break;
    }
    case 'no_preference':
      break;
  }
  // Individual taste noise.
  for (let i = 0; i < N; i++) w[i] = w[i]! * (0.5 + rng.next());
  return w;
}
