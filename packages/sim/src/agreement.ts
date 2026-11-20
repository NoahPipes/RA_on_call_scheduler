/**
 * How well a parser recovered the rules a templated comment was meant to
 * express (used by `npm run sim -- --parser llm`).
 */
import type { Rule } from '@ra/engine';

/** Identity of a rule ignoring strength. */
export function ruleKey(r: Rule): string {
  switch (r.type) {
    case 'prefer_weekday':
    case 'avoid_weekday':
      return `${r.type}:${[...r.weekdays].sort().join(',')}`;
    case 'prefer_period':
      return `${r.type}:${typeof r.period === 'string' ? r.period : `${r.period.start}..${r.period.end}`}`;
    case 'avoid_period':
      return `${r.type}:${r.start}..${r.end}`;
    case 'after_ra':
    case 'before_ra':
      return `${r.type}:${r.otherRaId}:${r.withinNights}`;
    case 'apart_from_ra':
      return `${r.type}:${r.otherRaId}:${r.atLeastNights}`;
    case 'spread_out':
    case 'bunch_up':
      return r.type;
    case 'note_only':
      return 'note_only';
  }
}

export type Agreement = {
  intended: number;
  recovered: number;
  strengthMatched: number;
  extra: number;
  /** Intended scored rules the parser missed, as "RA: key". */
  missedExamples: string[];
};

export function compareRules(pairs: { who: string; intended: Rule[]; parsed: Rule[] }[]): Agreement {
  const a: Agreement = { intended: 0, recovered: 0, strengthMatched: 0, extra: 0, missedExamples: [] };
  for (const { who, intended, parsed } of pairs) {
    const want = intended.filter((r) => r.type !== 'note_only');
    const got = parsed.filter((r) => r.type !== 'note_only');
    const used = new Set<number>();
    for (const w of want) {
      a.intended++;
      const i = got.findIndex((g, idx) => !used.has(idx) && ruleKey(g) === ruleKey(w));
      if (i < 0) {
        if (a.missedExamples.length < 8) a.missedExamples.push(`${who}: ${ruleKey(w)}`);
        continue;
      }
      used.add(i);
      a.recovered++;
      const g = got[i]!;
      if ('strength' in g && 'strength' in w && g.strength === w.strength) a.strengthMatched++;
    }
    a.extra += got.length - used.size;
  }
  return a;
}
