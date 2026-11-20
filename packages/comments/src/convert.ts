/**
 * Converts the LLM's name-based JSON into engine rules (RA ids, weekday
 * numbers, strengths 1–3) and validates every rule with the engine's
 * validateRule. Anything invalid becomes note_only (spec 6.2 step 2).
 */
import { validateRule, type Rule, type Weekday } from '@ra/engine';
import type { LlmRule } from './schema.js';
import type { ParseRequest, RosterEntry } from './types.js';

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const STRENGTH = { weak: 1, medium: 2, strong: 3 } as const;

/** Find an RA by the name used in a comment: first name, optionally with last name / initial. */
export function matchRosterName(name: string, roster: RosterEntry[], authorId: string): RosterEntry | 'ambiguous' | null {
  const parts = name.trim().toLowerCase().replace(/['’]s$/, '').split(/\s+/);
  const first = parts[0] ?? '';
  const rest = parts.slice(1).join(' ').replace(/\./g, '');
  let hits = roster.filter((r) => r.id !== authorId && r.firstName.toLowerCase() === first);
  if (hits.length > 1 && rest) hits = hits.filter((r) => (r.lastName ?? '').toLowerCase().startsWith(rest));
  if (hits.length === 1) return hits[0]!;
  return hits.length > 1 ? 'ambiguous' : null;
}

export function convertRules(llmRules: LlmRule[], req: ParseRequest): { rules: Rule[]; issues: string[] } {
  const rules: Rule[] = [];
  const issues: string[] = [];
  const raIds = new Set(req.roster.map((r) => r.id));
  const vctx = { raIds, selfId: req.authorId, termStart: req.termStart, termEnd: req.termEnd };

  for (const lr of llmRules) {
    const source = lr.quote?.trim() || lr.note?.trim() || req.comment.slice(0, 200);
    if (lr.type === 'note_only') {
      rules.push({ type: 'note_only', text: (lr.note ?? source).slice(0, 500) });
      continue;
    }
    const raw: Record<string, unknown> = { type: lr.type, strength: STRENGTH[lr.strength] };
    let explained = false;
    switch (lr.type) {
      case 'prefer_weekday':
      case 'avoid_weekday':
        raw.weekdays = lr.weekdays.map((w) => WEEKDAYS.indexOf(w.toLowerCase())).filter((n) => n >= 0) as Weekday[];
        break;
      case 'prefer_period':
        raw.period = lr.period === 'dates' ? { start: lr.start_date, end: lr.end_date } : lr.period;
        break;
      case 'avoid_period':
        raw.start = lr.start_date;
        raw.end = lr.end_date;
        break;
      case 'after_ra':
      case 'before_ra':
      case 'apart_from_ra': {
        const m = lr.other_ra ? matchRosterName(lr.other_ra, req.roster, req.authorId) : null;
        if (m === 'ambiguous') {
          issues.push(`"${lr.other_ra}" matches more than one RA; pick the right one.`);
          explained = true;
        } else if (!m) {
          issues.push(`"${lr.other_ra ?? '(no name)'}" is not on the roster (or is the author).`);
          explained = true;
        } else raw.otherRaId = m.id;
        if (lr.type === 'apart_from_ra') raw.atLeastNights = lr.nights ?? 2;
        else raw.withinNights = lr.nights ?? 1;
        break;
      }
      default:
        break;
    }
    const v = validateRule(raw, vctx, source);
    if (v.error && !explained) issues.push(`${v.error} (from: "${source}")`);
    rules.push(v.rule);
  }
  return { rules, issues };
}
