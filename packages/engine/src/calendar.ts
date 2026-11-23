/**
 * Academic calendar presets for the University of Missouri (Columbia),
 * 2026–2027 (from the registrar's calendar). They fill in a term's dates,
 * breaks and finals week; the admin can edit every value afterwards.
 *
 * Choices worth knowing (all editable):
 *  - A recess "begins at close of day Saturday" and classes "resume Monday",
 *    so the break nights are that Saturday through the following Saturday.
 *    The Sunday night before classes resume stays scheduled (students are back).
 *  - The first night is the first day of classwork; the last is the last day of the semester.
 *  - Finals week is Monday–Friday of final examinations.
 */
import type { NamedRange } from './settings';
import type { ISODate } from './types';

export type AcademicPreset = {
  id: string;
  label: string;
  name: string;
  start: ISODate;
  end: ISODate;
  breaks: NamedRange[];
  finalsRanges: NamedRange[];
};

export const ACADEMIC_PRESETS: AcademicPreset[] = [
  {
    id: 'mizzou-fall-2026',
    label: 'Fall 2026 (Mizzou calendar: Aug 24 – Dec 18)',
    name: 'Fall 2026',
    start: '2026-08-24',
    end: '2026-12-18',
    breaks: [{ name: 'Thanksgiving recess', start: '2026-11-21', end: '2026-11-28' }],
    finalsRanges: [{ name: 'Finals week', start: '2026-12-14', end: '2026-12-18' }],
  },
  {
    id: 'mizzou-spring-2027',
    label: 'Spring 2027 (Mizzou calendar: Jan 19 – May 14)',
    name: 'Spring 2027',
    start: '2027-01-19',
    end: '2027-05-14',
    breaks: [{ name: 'Spring recess', start: '2027-03-27', end: '2027-04-03' }],
    finalsRanges: [{ name: 'Finals week', start: '2027-05-10', end: '2027-05-14' }],
  },
];

export function findPreset(id: string | undefined | null): AcademicPreset | undefined {
  return ACADEMIC_PRESETS.find((p) => p.id === id);
}

/** Problems with a list of ranges (empty = fine). Used by the settings page before saving. */
export function checkRanges(ranges: NamedRange[], what: string): string[] {
  const errors: string[] = [];
  ranges.forEach((r, i) => {
    const label = `${what} ${i + 1}${r.name ? ` (${r.name})` : ''}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.start) || !/^\d{4}-\d{2}-\d{2}$/.test(r.end)) errors.push(`${label}: pick a start and an end date.`);
    else if (r.end < r.start) errors.push(`${label}: the end date is before the start date.`);
  });
  return errors;
}
