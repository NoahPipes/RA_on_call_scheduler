/**
 * Comment rules (spec section 6): plain-code scoring of approved rules,
 * validation of rules coming from a parser or the admin's dropdowns, and
 * human-readable descriptions. No AI here: an LLM only *suggests* rules.
 */
import { dayNumber, formatDate, isValidISODate, WEEKDAY_NAMES } from './dates.js';
import type { Assignments, EngineInput, ISODate, RaId, Rule, RuleResultData, RuleStrength, Weekday, Weights } from './types.js';

export const RULE_TYPES = [
  'prefer_weekday',
  'avoid_weekday',
  'prefer_period',
  'avoid_period',
  'after_ra',
  'before_ra',
  'apart_from_ra',
  'spread_out',
  'bunch_up',
  'note_only',
] as const;
export type RuleType = (typeof RULE_TYPES)[number];

export type RuleStatus = 'met' | 'partial' | 'missed';

/** satisfaction is 0..1; points = satisfaction × strength × commentMultiplier. */
export type RuleResult = RuleResultData;

export type CommentScore = {
  commentScore: number;
  results: RuleResult[];
  met: number;
  partial: number;
  missed: number;
};

/** Everything a rule needs to know about one schedule, for one RA. */
export type RuleContext = {
  termStart: number; // day number of first night
  termEnd: number; // day number of last night
  /** Weekdays that count as weekend in this term (from the nights' isWeekend flags). */
  weekendWeekdays: Set<number>;
  /** This RA's shifts: sorted day numbers, and whether each is a weekend night. */
  days: number[];
  weekend: boolean[];
  /** Other RAs' shifts (sorted day numbers). */
  daysOf: (raId: RaId) => number[];
};

const weekdayOfDay = (d: number) => (((d + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday

/**
 * How well one rule is satisfied, 0..1. Returns null for note_only.
 *
 * Weekday rules are measured against the shifts that *could* fall on those
 * days: an RA who prefers Wednesdays but must also work 3 weekend nights is
 * fully satisfied when all their weeknights are Wednesdays.
 */
export function ruleSatisfaction(rule: Rule, ctx: RuleContext): number | null {
  const { days } = ctx;
  const k = days.length;
  const share = (pred: (d: number, i: number) => boolean, denom = k) => {
    if (denom <= 0) return 1;
    let c = 0;
    days.forEach((d, i) => {
      if (pred(d, i)) c++;
    });
    return Math.min(1, c / denom);
  };

  switch (rule.type) {
    case 'note_only':
      return null;
    case 'prefer_weekday':
    case 'avoid_weekday': {
      const set = new Set<number>(rule.weekdays);
      const sel = [...set];
      const allWeekend = sel.length > 0 && sel.every((w) => ctx.weekendWeekdays.has(w));
      const noneWeekend = sel.every((w) => !ctx.weekendWeekdays.has(w));
      const nWk = ctx.weekend.filter(Boolean).length;
      const denom = allWeekend ? nWk : noneWeekend ? k - nWk : k;
      const s = share((d) => set.has(weekdayOfDay(d)), denom);
      if (rule.type === 'prefer_weekday') return denom === 0 ? 1 : s;
      return denom === 0 ? 1 : 1 - s;
    }
    case 'prefer_period': {
      if (k === 0) return 0;
      const [a, b] = periodBounds(rule.period, ctx);
      return share((d) => d >= a && d <= b);
    }
    case 'avoid_period': {
      if (k === 0) return 1;
      const a = dayNumber(rule.start);
      const b = dayNumber(rule.end);
      return 1 - share((d) => d >= a && d <= b);
    }
    case 'after_ra':
    case 'before_ra': {
      if (k === 0) return 0;
      const other = ctx.daysOf(rule.otherRaId);
      const n = Math.max(1, rule.withinNights);
      const sign = rule.type === 'after_ra' ? 1 : -1;
      return share((d) => other.some((o) => (d - o) * sign >= 1 && (d - o) * sign <= n));
    }
    case 'apart_from_ra': {
      if (k === 0) return 1;
      const other = ctx.daysOf(rule.otherRaId);
      const n = Math.max(1, rule.atLeastNights);
      return share((d) => other.every((o) => Math.abs(d - o) >= n));
    }
    case 'spread_out':
      return spreadScore(ctx);
    case 'bunch_up':
      return 1 - spreadScore(ctx);
  }
}

/**
 * 1 = shifts sit exactly at evenly spaced positions across the term;
 * drops by the average distance from those positions, measured in "slots"
 * (term length ÷ shift count). Half a slot off on average → 0.5.
 */
export function spreadScore(ctx: Pick<RuleContext, 'days' | 'termStart' | 'termEnd'>): number {
  const k = ctx.days.length;
  if (k <= 1) return 1;
  const L = ctx.termEnd - ctx.termStart + 1;
  const slot = L / k;
  let dev = 0;
  ctx.days.forEach((d, i) => {
    const ideal = ctx.termStart + (i + 0.5) * slot - 0.5;
    dev += Math.abs(d - ideal);
  });
  return Math.max(0, 1 - dev / k / slot);
}

function periodBounds(
  period: Extract<Rule, { type: 'prefer_period' }>['period'],
  ctx: Pick<RuleContext, 'termStart' | 'termEnd'>,
): [number, number] {
  if (typeof period === 'object') return [dayNumber(period.start), dayNumber(period.end)];
  const L = ctx.termEnd - ctx.termStart + 1;
  const third = L / 3;
  const idx = period === 'early' ? 0 : period === 'middle' ? 1 : 2;
  const a = ctx.termStart + Math.round(idx * third);
  const b = ctx.termStart + Math.round((idx + 1) * third) - 1;
  return [a, b];
}

export function ruleStatus(satisfaction: number, w: Pick<Weights, 'ruleMetAt' | 'ruleMissedBelow'>): RuleStatus {
  if (satisfaction >= w.ruleMetAt - 1e-9) return 'met';
  if (satisfaction < w.ruleMissedBelow) return 'missed';
  return 'partial';
}

/** Comment score for a schedule (spec 6.3): Σ satisfaction × strength × multiplier over approved rules. */
export function scoreComments(input: EngineInput, assignments: Assignments): CommentScore {
  const w = input.settings.weights;
  const weekendByDate = new Map(input.nights.map((n) => [n.date, n.isWeekend]));
  const dates = input.nights.map((n) => n.date).sort();
  const out: CommentScore = { commentScore: 0, results: [], met: 0, partial: 0, missed: 0 };
  if (dates.length === 0) return out;

  // Which weekdays count as weekend: majority vote of the nights.
  const wkVotes = new Array(7).fill(0);
  for (const n of input.nights) wkVotes[weekdayOfDay(dayNumber(n.date))] += n.isWeekend ? 1 : -1;
  const weekendWeekdays = new Set<number>(wkVotes.flatMap((v, i) => (v > 0 ? [i] : [])));

  const byRa = new Map<string, { day: number; weekend: boolean }[]>();
  for (const [date, ids] of Object.entries(assignments)) {
    if (!weekendByDate.has(date)) continue;
    for (const id of ids) {
      if (!byRa.has(id)) byRa.set(id, []);
      byRa.get(id)!.push({ day: dayNumber(date), weekend: weekendByDate.get(date)! });
    }
  }
  for (const list of byRa.values()) list.sort((a, b) => a.day - b.day);
  const daysOf = (id: string) => (byRa.get(id) ?? []).map((s) => s.day);
  const termStart = dayNumber(dates[0]!);
  const termEnd = dayNumber(dates[dates.length - 1]!);

  for (const ra of input.ras) {
    const mine = byRa.get(ra.id) ?? [];
    const ctx: RuleContext = {
      termStart,
      termEnd,
      weekendWeekdays,
      days: mine.map((s) => s.day),
      weekend: mine.map((s) => s.weekend),
      daysOf,
    };
    ra.rules.forEach((rule, ruleIndex) => {
      const s = ruleSatisfaction(rule, ctx);
      if (s === null || rule.type === 'note_only') return;
      const points = s * rule.strength * w.commentMultiplier;
      const status = ruleStatus(s, w);
      out.results.push({ raId: ra.id, ruleIndex, rule, satisfaction: s, status, points });
      out.commentScore += points;
      out[status]++;
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Validation (spec 6.2 step 2): anything invalid becomes note_only.
// ---------------------------------------------------------------------------

export type RuleValidationContext = {
  raIds: Set<RaId>;
  /** The RA who wrote the comment (can't refer to themselves). */
  selfId: RaId;
  termStart: ISODate;
  termEnd: ISODate;
};

export type RuleValidation = { rule: Rule; error?: string };

/** Returns the rule cleaned up, or a note_only carrying the reason if it's invalid. */
export function validateRule(raw: unknown, ctx: RuleValidationContext, sourceText = ''): RuleValidation {
  const fail = (error: string): RuleValidation => ({
    rule: { type: 'note_only', text: sourceText || error },
    error,
  });
  if (!raw || typeof raw !== 'object') return fail('Rule is not an object.');
  const r = raw as Record<string, unknown>;
  const type = r.type as RuleType;
  if (!RULE_TYPES.includes(type)) return fail(`Unknown rule type "${String(r.type)}".`);
  if (type === 'note_only') return { rule: { type: 'note_only', text: String(r.text ?? sourceText ?? '').slice(0, 500) } };

  const strength = r.strength;
  if (strength !== 1 && strength !== 2 && strength !== 3) return fail('Strength must be 1, 2 or 3.');
  const s = strength as RuleStrength;
  const inTerm = (d: unknown): d is string =>
    typeof d === 'string' && isValidISODate(d) && d >= ctx.termStart && d <= ctx.termEnd;
  const ra = (id: unknown): id is string => typeof id === 'string' && ctx.raIds.has(id) && id !== ctx.selfId;
  const posInt = (n: unknown, max: number): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= max;

  switch (type) {
    case 'prefer_weekday':
    case 'avoid_weekday': {
      const wds = r.weekdays;
      if (!Array.isArray(wds) || wds.length === 0 || wds.length > 6 || !wds.every((x) => Number.isInteger(x) && x >= 0 && x <= 6)) {
        return fail('Weekdays must be a non-empty list of 0–6 (and not all seven).');
      }
      return { rule: { type, weekdays: [...new Set(wds as Weekday[])].sort(), strength: s } };
    }
    case 'prefer_period': {
      const p = r.period;
      if (p === 'early' || p === 'middle' || p === 'late') return { rule: { type, period: p, strength: s } };
      if (p && typeof p === 'object') {
        const { start, end } = p as Record<string, unknown>;
        if (inTerm(start) && inTerm(end) && start <= end) return { rule: { type, period: { start, end }, strength: s } };
      }
      return fail('Period must be early, middle, late, or a date range inside the term.');
    }
    case 'avoid_period': {
      // Clip ranges that hang over the term edges ("week of Dec 10" in a term ending Dec 13).
      const start = typeof r.start === 'string' && r.start < ctx.termStart ? ctx.termStart : r.start;
      const end = typeof r.end === 'string' && r.end > ctx.termEnd ? ctx.termEnd : r.end;
      if (inTerm(start) && inTerm(end) && start <= end) return { rule: { type, start, end, strength: s } };
      return fail('Avoid period must be a date range overlapping the term.');
    }
    case 'after_ra':
    case 'before_ra':
      if (!ra(r.otherRaId)) return fail('Rule refers to an RA who is not on the roster.');
      if (!posInt(r.withinNights, 14)) return fail('"Within N nights" must be 1–14.');
      return { rule: { type, otherRaId: r.otherRaId, withinNights: r.withinNights, strength: s } };
    case 'apart_from_ra':
      if (!ra(r.otherRaId)) return fail('Rule refers to an RA who is not on the roster.');
      if (!posInt(r.atLeastNights, 14)) return fail('"At least N nights" must be 1–14.');
      return { rule: { type, otherRaId: r.otherRaId, atLeastNights: r.atLeastNights, strength: s } };
    case 'spread_out':
    case 'bunch_up':
      return { rule: { type, strength: s } };
  }
}

// ---------------------------------------------------------------------------
// Descriptions for the Comments page and comparison view.
// ---------------------------------------------------------------------------

const STRENGTH_WORD: Record<RuleStrength, string> = { 1: 'weak', 2: 'medium', 3: 'strong' };
const plural = (w: Weekday) => `${WEEKDAY_NAMES[w]}s`;

export function describeRule(rule: Rule, nameOf: (id: RaId) => string = (id) => id): string {
  const st = 'strength' in rule ? ` (${STRENGTH_WORD[rule.strength]})` : '';
  switch (rule.type) {
    case 'prefer_weekday':
      return `Prefers ${rule.weekdays.map(plural).join(', ')}${st}`;
    case 'avoid_weekday':
      return `Avoid ${rule.weekdays.map(plural).join(', ')}${st}`;
    case 'prefer_period':
      return typeof rule.period === 'string'
        ? `Prefers the ${rule.period} part of the term${st}`
        : `Prefers ${formatDate(rule.period.start)} – ${formatDate(rule.period.end)}${st}`;
    case 'avoid_period':
      return `Avoid ${formatDate(rule.start)} – ${formatDate(rule.end)}${st}`;
    case 'after_ra':
      return `Within ${rule.withinNights} night${rule.withinNights === 1 ? '' : 's'} after ${nameOf(rule.otherRaId)}${st}`;
    case 'before_ra':
      return `Within ${rule.withinNights} night${rule.withinNights === 1 ? '' : 's'} before ${nameOf(rule.otherRaId)}${st}`;
    case 'apart_from_ra':
      return `At least ${rule.atLeastNights} nights from ${nameOf(rule.otherRaId)}${st}`;
    case 'spread_out':
      return `Spread shifts out${st}`;
    case 'bunch_up':
      return `Bunch shifts together${st}`;
    case 'note_only':
      return `Note: ${rule.text}`;
  }
}
