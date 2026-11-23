/** Per-night flags shown to RAs and in exports. Pure: used on the server and in the browser. */
import { formatDate, type Night } from '@ra/engine';

export type ShiftHours = { shiftHours: string; finalsShiftHours: string };

export function hoursFor(night: Pick<Night, 'finals'> | undefined, h: ShiftHours): string {
  return night?.finals ? h.finalsShiftHours : h.shiftHours;
}

/** Short text such as "Finals week: 5pm–8am" or "2 RAs", or null for an ordinary night. */
export function nightNote(night: Night | undefined, h: ShiftHours): string | null {
  if (!night) return null;
  const parts: string[] = [];
  if (night.finals) parts.push(`Finals week: ${h.finalsShiftHours}`);
  if (night.required > 1) parts.push(`${night.required} RAs`);
  return parts.length ? parts.join(' · ') : null;
}

/** "Thu Nov 26 (Finals week: 5pm–8am, with Maya)" for emails and calendar text. */
export function describeShift(night: Night | undefined, date: string, h: ShiftHours, partners: string[] = []): string {
  const bits: string[] = [];
  if (night?.finals) bits.push(`finals week, ${h.finalsShiftHours}`);
  if (partners.length) bits.push(`with ${partners.join(' and ')}`);
  return `${formatDate(date)}${bits.length ? ` (${bits.join('; ')})` : ''}`;
}
