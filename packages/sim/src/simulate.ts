/**
 * Fake RA generator (spec 10.2). Pure and seedable: the same options always
 * produce the same RAs, picks, blackouts and comments.
 *
 * Contention c ∈ [0, 1]: each RA's desire for a night is
 *   (1 − c) × personal(persona) + c × shared popularity
 * so c = 0 means everyone wants different nights and c = 1 means everyone
 * fights over the same ones. "Hot" nights (football Saturdays, Halloween, the
 * night before break) are both wanted and blacked out a lot.
 */
import {
  addDays,
  buildNights,
  checkSubmission,
  findPreset,
  createRng,
  dayNumber,
  defaultTermSettings,
  mergeSettings,
  pickCounts,
  toEngineSettings,
  weekdayOf,
  type DeepPartial,
  type EngineInput,
  type EngineSettings,
  type ISODate,
  type Night,
  type NightOverride,
  type PickCounts,
  type Rng,
  type Rule,
  type Submission,
  type SubmissionCheck,
  type TermSettings,
  type Weekday,
} from '@ra/engine';
import { extraComment, joinComments, personaComment } from './comments';
import { simName } from './names';
import { PERSONAS, personalWeights, type Persona } from './personas';

/** Simulator knobs (not term settings: these only shape the fake data). */
export type SimKnobs = {
  /** How many Saturdays become "home football game" hot nights. */
  hotSaturdays: number;
  /** Chance an RA blacks out any given hot night. */
  hotBlackoutProb: number;
  /** Shared popularity of a hot night vs. ~1 for ordinary nights. */
  hotPopularity: number;
  /** Share of blackout days that come in multi-day blocks (trips, exam weeks). */
  blockShare: number;
  blockMin: number;
  blockMax: number;
  /** Relative frequency of each persona. */
  personaMix: Record<Persona, number>;
  /** Chance an RA with a persona writes the matching comment. */
  commentProb: number;
  /** Chance any RA adds an extra comment (avoid a week, not next to someone, a note). */
  extraCommentProb: number;
  /** After picking a night, nearby nights (closer than the min gap) keep this share of their weight. */
  neighborDamping: number;
};

export const DEFAULT_SIM_KNOBS: SimKnobs = {
  hotSaturdays: 5,
  hotBlackoutProb: 0.3,
  hotPopularity: 5,
  blockShare: 0.5,
  blockMin: 3,
  blockMax: 5,
  personaMix: { weekday_regular: 1, early_bird: 1, late_finisher: 1, buddy: 1, spreader: 1, no_preference: 1 },
  commentProb: 0.85,
  extraCommentProb: 0.25,
  neighborDamping: 0.3,
};

export type SimOptions = {
  ras: number;
  seed: number;
  contention: number;
  /** Default Monday Aug 24 2026. */
  start?: ISODate;
  weeks?: number;
  extraDays?: number;
  /** An academic calendar preset id (e.g. "mizzou-fall-2026"): sets the dates, breaks and finals week. Overrides start/weeks/extraDays. */
  preset?: string;
  /**
   * Pilot mode: the total number of RAs the term will have (real + fake). Pick counts
   * (top picks, backups, weekend minimums) come from this, so fake RAs fill a real
   * term's forms exactly the way real RAs must. Default: `ras`.
   */
  pickCountRas?: number;
  /** First names already taken (e.g. by real RAs): fake RAs get other names. */
  avoidNames?: string[];
  /** Make the first (simulated) home football Saturday a two-RA night. Default false. */
  doubleFirstGame?: boolean;
  /** Extra two-RA nights (dates inside the term). */
  doubleDates?: ISODate[];
  /** Term setting overrides (blackout range, weekend days, etc.). */
  term?: Partial<TermSettings>;
  overrides?: NightOverride[];
  knobs?: Partial<SimKnobs>;
  /** Attach each comment's intended rules as if an admin approved them (default true). */
  attachRules?: boolean;
  /** Engine setting overrides (runs, time budget, weights...). */
  engine?: DeepPartial<EngineSettings>;
};

export type SimRa = {
  id: string;
  firstName: string;
  lastName: string;
  /** Uses the reserved .invalid domain so a sandbox can never email a fake RA. */
  email: string;
  persona: Persona;
  favoriteWeekdays: Weekday[];
  buddyId?: string;
  comment: string | null;
  /** The rules the comment is meant to express (ground truth for parser tests). */
  intendedRules: Rule[];
  submission: Submission;
  check: SubmissionCheck;
};

export type Simulation = {
  options: SimOptions;
  term: TermSettings;
  nights: Night[];
  counts: PickCounts;
  hotNights: ISODate[];
  /** Nights needing more than one RA (the sandbox stores these as night overrides). */
  doubleNights: ISODate[];
  /** Every per-night override used to build the nights (including the double nights). */
  overrides: NightOverride[];
  ras: SimRa[];
  input: EngineInput;
};

export const DEFAULT_SIM_START = '2026-08-24';

export function simulate(opts: SimOptions): Simulation {
  if (!(opts.contention >= 0 && opts.contention <= 1)) throw new Error('contention must be between 0 and 1');
  if (!Number.isInteger(opts.ras) || opts.ras < 1) throw new Error('ras must be a positive whole number');
  const knobs: SimKnobs = { ...DEFAULT_SIM_KNOBS, ...opts.knobs };
  const rng = createRng(opts.seed);
  const preset = opts.preset ? findPreset(opts.preset) : undefined;
  if (opts.preset && !preset) throw new Error(`Unknown calendar preset "${opts.preset}"`);
  const start = preset?.start ?? opts.start ?? DEFAULT_SIM_START;
  const days = (opts.weeks ?? 16) * 7 + (opts.extraDays ?? 0);
  const end = preset?.end ?? addDays(start, days - 1);
  const term: TermSettings = {
    ...defaultTermSettings(start, end),
    ...(preset ? { breaks: preset.breaks, finalsRanges: preset.finalsRanges } : {}),
    ...opts.term,
  };
  const overrides: NightOverride[] = [...(opts.overrides ?? [])];
  const nights = buildNights(term, overrides);
  const N = nights.length;
  const c = opts.contention;

  // Shared popularity profile + hot nights.
  const { hot, football } = pickHotNights(nights, term, knobs, rng);

  // Two-RA nights. The first football game of the season is typically covered by two RAs.
  const doubleNights = new Set<ISODate>(nights.filter((n) => n.required > 1).map((n) => n.date));
  const addDouble = (date: ISODate | undefined) => {
    const night = date ? nights.find((n) => n.date === date) : undefined;
    if (!night || night.required > 1) return;
    night.required = 2;
    doubleNights.add(night.date);
    const o = overrides.find((x) => x.date === night.date);
    if (o) o.required = 2;
    else overrides.push({ date: night.date, required: 2 });
  };
  if (opts.doubleFirstGame) addDouble(football[0]);
  for (const d of opts.doubleDates ?? []) addDouble(d);
  // Pick counts depend on the total number of slots, so they come after the double nights.
  const counts = pickCounts(term, nights, Math.max(opts.ras, opts.pickCountRas ?? opts.ras));
  const hotIdx = new Set(hot.map((d) => nights.findIndex((n) => n.date === d)));
  const popularity = nights.map((_, i) => (hotIdx.has(i) ? knobs.hotPopularity : 0.3 + rng.next() * 1.4));

  // Personas: everyone but buddies first, so buddies can follow a real RA.
  const personas = Array.from({ length: opts.ras }, () => weightedPick(knobs.personaMix, rng));
  const order = [...personas.keys()].sort((a, b) => Number(personas[a] === 'buddy') - Number(personas[b] === 'buddy'));
  const mondays = nights.map((n) => n.date).filter((d) => weekdayOf(d) === 1 && dayNumber(d) + 6 <= dayNumber(nights[N - 1]!.date));

  // Fixed name list, skipping any first names that real RAs already use.
  const taken = new Set((opts.avoidNames ?? []).map((n) => n.toLowerCase()));
  const names: { first: string; last: string }[] = [];
  for (let k = 0; names.length < opts.ras && k < 10_000; k++) {
    const n = simName(k);
    if (!taken.has(n.first.toLowerCase())) names.push(n);
  }
  const ras: SimRa[] = new Array(opts.ras);
  const topIdxById = new Map<string, number[]>();
  for (const i of order) {
    const { first, last } = names[i]!;
    const id = `sim-${String(i + 1).padStart(2, '0')}`;
    let persona = personas[i]!;
    const favoriteWeekdays = rng.shuffle([0, 1, 2, 3, 4, 5, 6] as Weekday[]).slice(0, 1 + rng.int(2)).sort() as Weekday[];
    let buddy: SimRa | undefined;
    if (persona === 'buddy') {
      const targets = ras.filter((r) => r && r.persona !== 'buddy');
      if (targets.length === 0) persona = 'no_preference';
      else buddy = rng.pick(targets);
    }

    // Blackouts first (they constrain everything else).
    const blackoutIdx = drawBlackouts(N, counts, hotIdx, knobs, rng);

    const personal = personalWeights(
      nights,
      { persona, favoriteWeekdays, topPicks: counts.topPicks, buddyTopIdx: buddy ? topIdxById.get(buddy.id) : undefined },
      rng,
    );
    const meanP = mean(personal);
    const meanPop = mean(popularity);
    const desire = personal.map((p, n) => ((1 - c) * p) / meanP + (c * popularity[n]!) / meanPop);
    // Hot nights: everyone is a bit keener on the ones they didn't black out.
    for (const n of hotIdx) desire[n] = desire[n]! * 1.5;

    const taken = new Set<number>(blackoutIdx);
    const drawKind = (weights: number[], count: number) => {
      const weekendFirst = drawPicks(nights, weights, Math.min(counts.weekendQuota, count), taken, rng, term.minGapDays, knobs.neighborDamping, (n) =>
        nights[n]!.isWeekend,
      );
      const rest = drawPicks(nights, weights, count - weekendFirst.length, taken, rng, term.minGapDays, knobs.neighborDamping);
      return [...weekendFirst, ...rest];
    };
    const topIdx = drawKind(desire, counts.topPicks);
    const backupIdx = drawKind(desire.map((x) => Math.pow(x, 0.7)), counts.backups);
    topIdxById.set(id, [...topIdx].sort((a, b) => a - b));

    const submission: Submission = {
      top: topIdx.map((n) => nights[n]!.date).sort(),
      backup: backupIdx.map((n) => nights[n]!.date).sort(),
      blackout: [...blackoutIdx].map((n) => nights[n]!.date).sort(),
    };
    ras[i] = {
      id,
      firstName: first,
      lastName: last,
      email: `${first.toLowerCase()}.${last.toLowerCase()}@sim.invalid`,
      persona,
      favoriteWeekdays,
      buddyId: buddy?.id,
      comment: null,
      intendedRules: [],
      submission,
      check: { errors: [], warnings: [] },
    };
  }

  // Comments (need every RA to exist so "not next to X" can name anyone).
  for (const ra of ras) {
    const parts = [];
    if (ra.persona !== 'no_preference' && rng.next() < knobs.commentProb) {
      const buddy = ras.find((r) => r.id === ra.buddyId);
      const pc = personaComment({
        rng,
        persona: ra.persona,
        favoriteWeekdays: ra.favoriteWeekdays,
        buddyName: buddy?.firstName,
        buddyId: buddy?.id,
        mondays,
      });
      if (pc) parts.push(pc);
    }
    if (rng.next() < knobs.extraCommentProb) {
      const others = ras.filter((r) => r.id !== ra.id && r.id !== ra.buddyId);
      const other = others.length ? rng.pick(others) : undefined;
      const ec = extraComment({
        rng,
        persona: ra.persona,
        favoriteWeekdays: ra.favoriteWeekdays,
        other: other && { name: other.firstName, id: other.id },
        mondays,
      });
      if (ec) parts.push(ec);
    }
    const joined = joinComments(parts, term.commentMaxLength);
    ra.comment = joined?.text ?? null;
    ra.intendedRules = joined?.rules ?? [];
    ra.submission.comment = ra.comment ?? undefined;
    ra.check = checkSubmission(ra.submission, nights, counts, term);
  }

  const settings = mergeSettings(toEngineSettings(term, opts.seed), opts.engine ?? {});
  const input: EngineInput = {
    nights,
    ras: ras.map((r) => ({
      id: r.id,
      name: r.firstName,
      top: r.submission.top,
      backup: r.submission.backup,
      blackout: r.submission.blackout,
      rules: opts.attachRules === false ? [] : r.intendedRules,
    })),
    settings,
  };
  return { options: opts, term, nights, counts, hotNights: hot, doubleNights: [...doubleNights].sort(), overrides, ras, input };
}

// ---------------------------------------------------------------------------

function pickHotNights(nights: Night[], term: TermSettings, k: SimKnobs, rng: Rng): { hot: ISODate[]; football: ISODate[] } {
  const hot = new Set<ISODate>();
  const dates = new Set(nights.map((n) => n.date));
  // Halloween in any year the term covers.
  for (const n of nights) if (n.date.endsWith('-10-31')) hot.add(n.date);
  // Night before break: the night before the first excluded date or break, else the Wednesday before Thanksgiving.
  const firstExcluded = [...term.excludedDates, ...(term.breaks ?? []).map((b) => b.start)].sort()[0];
  if (firstExcluded && dates.has(addDays(firstExcluded, -1))) hot.add(addDays(firstExcluded, -1));
  else {
    for (const n of nights) {
      const [, mm, dd] = n.date.split('-').map(Number);
      // Thanksgiving = 4th Thursday of November → the Wednesday before is Nov 21–27.
      if (mm === 11 && weekdayOf(n.date) === 3 && dd! >= 21 && dd! <= 27) hot.add(n.date);
    }
  }
  // Home football Saturdays.
  const saturdays = rng.shuffle(nights.filter((n) => weekdayOf(n.date) === 6).map((n) => n.date));
  const football = saturdays.slice(0, k.hotSaturdays).sort();
  for (const d of football) hot.add(d);
  return { hot: [...hot].sort(), football };
}

function drawBlackouts(N: number, counts: PickCounts, hotIdx: Set<number>, k: SimKnobs, rng: Rng): Set<number> {
  const target = counts.blackoutMin + rng.int(counts.blackoutMax - counts.blackoutMin + 1);
  const out = new Set<number>();
  // Blocks of consecutive nights (trips, exam weeks).
  let guard = 0;
  while (out.size < Math.round(target * k.blockShare) && guard++ < 50) {
    const len = k.blockMin + rng.int(k.blockMax - k.blockMin + 1);
    const s = rng.int(Math.max(1, N - len + 1));
    for (let i = s; i < s + len && i < N && out.size < target; i++) out.add(i);
  }
  for (const n of hotIdx) if (out.size < target && rng.next() < k.hotBlackoutProb) out.add(n);
  guard = 0;
  while (out.size < target && guard++ < 10_000) out.add(rng.int(N));
  return out;
}

/** Sequential weighted draws without replacement; nearby nights get damped so picks spread naturally. */
function drawPicks(
  nights: Night[],
  weights: number[],
  k: number,
  taken: Set<number>,
  rng: Rng,
  minGap: number,
  damping: number,
  filter?: (n: number) => boolean,
): number[] {
  const w = weights.map((x, n) => (taken.has(n) || (filter && !filter(n)) ? 0 : x));
  const picked: number[] = [];
  const day = nights.map((n) => dayNumber(n.date));
  for (let j = 0; j < k; j++) {
    const total = w.reduce((a, b) => a + b, 0);
    if (total <= 0) break;
    let x = rng.next() * total;
    let n = 0;
    while (n < w.length - 1 && (x -= w[n]!) > 0) n++;
    if (!(w[n]! > 0)) n = w.findIndex((v) => v > 0); // float edge case
    picked.push(n);
    taken.add(n);
    w[n] = 0;
    for (let m = 0; m < w.length; m++) if (m !== n && Math.abs(day[m]! - day[n]!) < minGap) w[m] = w[m]! * damping;
  }
  return picked;
}

function weightedPick<K extends string>(mix: Record<K, number>, rng: Rng): K {
  const keys = (PERSONAS as readonly string[]).filter((p) => p in mix) as K[];
  const total = keys.reduce((a, key) => a + Math.max(0, mix[key]), 0);
  let x = rng.next() * total;
  for (const key of keys) if ((x -= Math.max(0, mix[key])) < 0) return key;
  return keys[keys.length - 1]!;
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 1;
}
