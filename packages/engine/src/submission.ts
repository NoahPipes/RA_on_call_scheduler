/**
 * RA preference-form rules (spec section 4). Shared by the web form (live
 * counters + submit validation) and the simulator (to prove fake RAs submit
 * valid forms).
 */
import { dayNumber, formatDate } from './dates.js';
import type { TermSettings } from './settings.js';
import type { ISODate, Night } from './types.js';

export type PickCounts = {
  /** Exactly this many top picks. */
  topPicks: number;
  /** Exactly this many backups. */
  backups: number;
  blackoutMin: number;
  blackoutMax: number;
  /** Weekend nights required among top picks (and among backups). */
  weekendQuota: number;
  /** Shifts each RA will work (min/max differ when it doesn't divide evenly). */
  shiftsMin: number;
  shiftsMax: number;
};

export function pickCounts(
  term: Pick<TermSettings, 'topPicksExtra' | 'backupsPerRa' | 'blackoutMin' | 'blackoutMax' | 'weekendQuota'>,
  nights: Night[],
  activeRas: number,
): PickCounts {
  const R = Math.max(1, activeRas);
  const T = nights.reduce((s, n) => s + n.required, 0);
  const W = nights.reduce((s, n) => s + (n.isWeekend ? n.required : 0), 0);
  const shiftsMax = Math.ceil(T / R);
  const topPicks = shiftsMax + term.topPicksExtra;
  const weekendQuota = term.weekendQuota === 'auto' ? Math.ceil(W / R) : term.weekendQuota;
  return {
    topPicks,
    backups: term.backupsPerRa === 'same_as_top' ? topPicks : term.backupsPerRa,
    blackoutMin: term.blackoutMin,
    blackoutMax: term.blackoutMax,
    weekendQuota,
    shiftsMin: Math.floor(T / R),
    shiftsMax,
  };
}

export type Submission = {
  top: ISODate[];
  backup: ISODate[];
  blackout: ISODate[];
  comment?: string;
};

export type SubmissionCheck = {
  /** Block submitting. */
  errors: string[];
  /** Allowed, but shown to the RA. */
  warnings: string[];
};

export function checkSubmission(
  sub: Submission,
  nights: Night[],
  counts: PickCounts,
  opts: { minGapDays: number; commentMaxLength: number },
): SubmissionCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const byDate = new Map(nights.map((n) => [n.date, n]));

  const all = [...sub.top, ...sub.backup, ...sub.blackout];
  const outside = [...new Set(all.filter((d) => !byDate.has(d)))];
  if (outside.length) {
    errors.push(`These days aren't schedulable nights in this term: ${outside.sort().map(fmtSafe).join(', ')}.`);
  }
  const seen = new Map<string, number>();
  for (const d of all) seen.set(d, (seen.get(d) ?? 0) + 1);
  const dupes = [...seen].filter(([, c]) => c > 1).map(([d]) => d);
  if (dupes.length) errors.push(`Each day can only be one kind. Marked more than once: ${dupes.sort().map(fmtSafe).join(', ')}.`);

  const uniq = (xs: string[]) => new Set(xs).size;
  if (uniq(sub.top) !== counts.topPicks) errors.push(`Pick exactly ${counts.topPicks} top picks (you have ${uniq(sub.top)}).`);
  if (uniq(sub.backup) !== counts.backups) errors.push(`Pick exactly ${counts.backups} backups (you have ${uniq(sub.backup)}).`);
  const nb = uniq(sub.blackout);
  if (nb < counts.blackoutMin || nb > counts.blackoutMax) {
    errors.push(`Mark between ${counts.blackoutMin} and ${counts.blackoutMax} blackout days (you have ${nb}).`);
  }

  const weekendCount = (xs: string[]) => new Set(xs).size - new Set(xs.filter((d) => !byDate.get(d)?.isWeekend)).size;
  const wkTop = weekendCount(sub.top);
  const wkBackup = weekendCount(sub.backup);
  if (wkTop < counts.weekendQuota) {
    errors.push(`Include at least ${counts.weekendQuota} weekend nights in your top picks (you have ${wkTop}).`);
  }
  if (wkBackup < counts.weekendQuota) {
    errors.push(`Include at least ${counts.weekendQuota} weekend nights in your backups (you have ${wkBackup}).`);
  }

  const tops = [...new Set(sub.top)].filter((d) => byDate.has(d)).sort();
  for (let i = 1; i < tops.length; i++) {
    if (dayNumber(tops[i]!) - dayNumber(tops[i - 1]!) < opts.minGapDays) {
      warnings.push(`You picked ${formatDate(tops[i - 1]!)} and ${formatDate(tops[i]!)}; you can only get one.`);
    }
  }

  if ((sub.comment ?? '').length > opts.commentMaxLength) {
    errors.push(`Comment is too long (${sub.comment!.length}/${opts.commentMaxLength} characters).`);
  }
  return { errors, warnings };
}

function fmtSafe(d: string): string {
  try {
    return formatDate(d);
  } catch {
    return d;
  }
}
