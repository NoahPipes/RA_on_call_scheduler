/**
 * Templated comments (spec 10.2: "Comments come from templates by default").
 * Each template also returns the rules an admin would approve for it, so the
 * simulator can test comment scoring before (and independently of) any LLM.
 */
import { addDays, formatDate, type ISODate, type Rng, type Rule, type RuleStrength, type Weekday } from '@ra/engine';
import type { Persona } from './personas.js';

export type TemplatedComment = { text: string; rules: Rule[] };

const DAY_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

function daysPhrase(days: Weekday[]): string {
  const names = days.map((d) => DAY_PLURAL[d]!);
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function strengthOf(rng: Rng): RuleStrength {
  const x = rng.next();
  return x < 0.3 ? 1 : x < 0.8 ? 2 : 3;
}

export type CommentContext = {
  rng: Rng;
  persona: Persona;
  favoriteWeekdays: Weekday[];
  buddyName?: string;
  buddyId?: string;
  /** Another RA (name + id) that can be named in "not next to" comments. */
  other?: { name: string; id: string };
  /** Mondays inside the term, for "avoid the week of ..." comments. */
  mondays: ISODate[];
};

/** Main comment for the persona (or null if this RA writes nothing). */
export function personaComment(ctx: CommentContext): TemplatedComment | null {
  const { rng } = ctx;
  const s = strengthOf(rng);
  switch (ctx.persona) {
    case 'weekday_regular': {
      const days = daysPhrase(ctx.favoriteWeekdays);
      const text =
        s === 1 ? `${days} if possible.` : s === 2 ? `I prefer ${days}.` : `I really need ${days}; I have early classes the other days.`;
      return { text, rules: [{ type: 'prefer_weekday', weekdays: [...ctx.favoriteWeekdays], strength: s }] };
    }
    case 'early_bird': {
      const text =
        s === 1
          ? 'Earlier in the term would be nice if possible.'
          : s === 2
            ? 'Earlier in the semester works best.'
            : 'I really need my shifts early in the semester; I student-teach later on.';
      return { text, rules: [{ type: 'prefer_period', period: 'early', strength: s }] };
    }
    case 'late_finisher': {
      const text =
        s === 1
          ? 'Later in the semester if possible.'
          : s === 2
            ? 'Later is better, I have a heavy start.'
            : 'I really need later shifts; my first month is packed with lab hours.';
      return { text, rules: [{ type: 'prefer_period', period: 'late', strength: s }] };
    }
    case 'buddy': {
      if (!ctx.buddyName || !ctx.buddyId) return null;
      const within = rng.next() < 0.6 ? 1 : 2;
      const text =
        within === 1
          ? `I like having my shifts right after ${ctx.buddyName}'s.`
          : `If possible, put me a night or two after ${ctx.buddyName}.`;
      return {
        text,
        rules: [{ type: 'after_ra', otherRaId: ctx.buddyId, withinNights: within, strength: within === 1 ? s : 1 }],
      };
    }
    case 'spreader': {
      const text = s === 3 ? 'I really need my shifts spread out across the semester.' : 'Please spread mine out.';
      return { text, rules: [{ type: 'spread_out', strength: s === 3 ? 3 : 2 }] };
    }
    case 'no_preference':
      return null;
  }
}

/** Occasional extra comment any RA might add. */
export function extraComment(ctx: CommentContext): TemplatedComment | null {
  const { rng } = ctx;
  const x = rng.next();
  if (x < 0.45 && ctx.mondays.length > 0) {
    const monday = rng.pick(ctx.mondays);
    return {
      text: `Avoid the week of ${formatDate(monday).slice(4)} if possible.`,
      rules: [{ type: 'avoid_period', start: monday, end: addDays(monday, 6), strength: 1 }],
    };
  }
  if (x < 0.8 && ctx.other) {
    return {
      text: `Not right next to ${ctx.other.name}, please.`,
      rules: [{ type: 'apart_from_ra', otherRaId: ctx.other.id, atLeastNights: 2, strength: 2 }],
    };
  }
  const note = rng.pick([
    "I'm usually free, put me wherever.",
    'I have a car if anyone needs a ride for duty supplies.',
    "I'm fine covering a holiday night if it helps.",
  ]);
  return { text: note, rules: [{ type: 'note_only', text: note }] };
}

export function joinComments(parts: TemplatedComment[], maxLength: number): TemplatedComment | null {
  if (parts.length === 0) return null;
  let text = parts[0]!.text;
  for (const p of parts.slice(1)) text += ` Also: ${lowerFirst(p.text)}`;
  return { text: text.slice(0, maxLength), rules: parts.flatMap((p) => p.rules) };
}

/** "Avoid the week…" → "avoid the week…", but keep "I'm…" / "I have…" capitalized. */
function lowerFirst(s: string): string {
  return /^I\b/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
}
