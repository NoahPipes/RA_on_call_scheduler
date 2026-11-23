'use server';

import { checkRanges, defaultTermSettings, findPreset, isValidISODate, type NamedRange, type TermSettings, type Weekday } from '@ra/engine';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth/current';
import { createClient } from '@/lib/supabase/server';
import { parseShiftHours } from '@/lib/schedule/hours';
import { loadTerm } from '@/lib/term/load';
import { settingsToJson, termSettingsOf } from '@/lib/term/settings';

export type FormState = { error?: string; ok?: string } | null;

function datesOk(start: string, end: string): string | null {
  if (!isValidISODate(start) || !isValidISODate(end)) return 'Pick a start and end date.';
  if (end < start) return 'The end date is before the start date.';
  return null;
}

export async function createTermAction(_p: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const name = String(form.get('name') ?? '').trim();
  const start = String(form.get('start') ?? '');
  const end = String(form.get('end') ?? '');
  const deadline = String(form.get('deadline') ?? '') || null;
  if (!name) return { error: 'Give the term a name.' };
  const bad = datesOk(start, end);
  if (bad) return { error: bad };
  const db = await createClient();
  // An academic calendar preset (e.g. Mizzou Fall 2026) also fills in the breaks and finals week.
  const preset = findPreset(String(form.get('preset') ?? ''));
  const settings: TermSettings = {
    ...defaultTermSettings(start, end),
    ...(preset ? { breaks: preset.breaks, finalsRanges: preset.finalsRanges } : {}),
  };
  const { data: term, error } = await db
    .from('terms')
    .insert({ name, start_date: start, end_date: end, submission_deadline: deadline, settings: settingsToJson(settings) })
    .select('id')
    .single();
  if (error || !term) return { error: error?.message ?? 'Could not create the term.' };
  // Everyone active on the roster with the RA role joins by default.
  const { data: ras } = await db.from('users').select('id').eq('active', true).eq('is_fake', false).eq('role', 'ra');
  if (ras?.length) await db.from('term_members').insert(ras.map((u) => ({ term_id: term.id, user_id: u.id })));
  redirect(`/admin/terms/${term.id}/settings`);
}

export async function duplicateTermAction(_p: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const db = await createClient();
  const source = await loadTerm(db, String(form.get('termId')));
  if (!source) return { error: 'Term not found.' };
  const start = String(form.get('start') ?? '');
  const end = String(form.get('end') ?? '');
  const bad = datesOk(start, end);
  if (bad) return { error: bad };
  const { data: term, error } = await db
    .from('terms')
    .insert({ name: String(form.get('name') || `${source.name} (copy)`), start_date: start, end_date: end, settings: source.settings })
    .select('id')
    .single();
  if (error || !term) return { error: error?.message ?? 'Could not copy the term.' };
  const { data: members } = await db.from('term_members').select('user_id, is_participating').eq('term_id', source.id);
  if (members?.length) {
    await db.from('term_members').insert(members.map((m) => ({ term_id: term.id, user_id: m.user_id, is_participating: m.is_participating })));
  }
  redirect(`/admin/terms/${term.id}/settings`);
}

export async function deleteTermAction(form: FormData): Promise<void> {
  await requireAdmin();
  const db = await createClient();
  const termId = String(form.get('termId'));
  const term = await loadTerm(db, termId);
  // Fake RAs (sandbox or pilot) belong to their term: remove them with it.
  {
    const { createAdminClient } = await import('@/lib/supabase/admin');
    const { removeFakeRas } = await import('@/lib/sim/persist');
    await removeFakeRas(createAdminClient(), termId);
  }
  await db.from('terms').delete().eq('id', termId);
  revalidatePath('/admin/terms');
  redirect('/admin/terms');
}

const num = (form: FormData, key: string, min: number, max: number, label: string): number => {
  const v = Number(form.get(key));
  if (!Number.isInteger(v) || v < min || v > max) throw new Error(`${label} must be a whole number from ${min} to ${max}.`);
  return v;
};

export async function saveSettingsAction(_p: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const db = await createClient();
  const termId = String(form.get('termId'));
  const term = await loadTerm(db, termId);
  if (!term) return { error: 'Term not found.' };
  try {
    const name = String(form.get('name') ?? '').trim();
    const start = String(form.get('start') ?? '');
    const end = String(form.get('end') ?? '');
    if (!name) throw new Error('Give the term a name.');
    const bad = datesOk(start, end);
    if (bad) throw new Error(bad);
    const status = String(form.get('status')) as 'draft' | 'collecting' | 'generating' | 'published';
    if (!['draft', 'collecting', 'generating', 'published'].includes(status)) throw new Error('Unknown status.');
    const wq = String(form.get('weekendQuota') ?? 'auto').trim();
    const blackoutMin = num(form, 'blackoutMin', 0, 200, 'Minimum blackouts');
    const blackoutMax = num(form, 'blackoutMax', 0, 200, 'Maximum blackouts');
    if (blackoutMax < blackoutMin) throw new Error('Maximum blackouts is less than the minimum.');
    const weekendWeekdays = form.getAll('weekendWeekdays').map(Number).filter((n) => n >= 0 && n <= 6) as Weekday[];
    const backups = String(form.get('backupsPerRa') ?? 'same_as_top').trim();
    const current = termSettingsOf(term);
    const next: TermSettings = {
      ...current,
      startDate: start,
      endDate: end,
      defaultRequired: num(form, 'defaultRequired', 1, 10, 'RAs per night'),
      weekendWeekdays,
      weekendQuota: wq === '' || wq === 'auto' ? 'auto' : num(form, 'weekendQuota', 0, 100, 'Weekend nights per RA'),
      minGapDays: num(form, 'minGapDays', 1, 14, 'Minimum days between shifts'),
      topPicksExtra: num(form, 'topPicksExtra', 0, 30, 'Extra top picks'),
      backupsPerRa: backups === '' || backups === 'same_as_top' ? 'same_as_top' : num(form, 'backupsPerRa', 0, 100, 'Backups per RA'),
      blackoutMin,
      blackoutMax,
      commentMaxLength: num(form, 'commentMaxLength', 0, 2000, 'Comment length'),
      extraShiftPins: form.getAll('extraShiftPins').map(String),
    };
    const { error } = await db
      .from('terms')
      .update({
        name,
        start_date: start,
        end_date: end,
        submission_deadline: String(form.get('deadline') ?? '') || null,
        status,
        settings: settingsToJson(next),
      })
      .eq('id', termId);
    if (error) throw new Error(error.message);
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Could not save.' };
  }
  revalidatePath(`/admin/terms/${termId}`, 'layout');
  return { ok: 'Saved.' };
}

export type OverrideInput = {
  termId: string;
  date: string;
  required: number | null;
  isWeekend: boolean | null;
  locked: string[];
  forbidden: string[];
};

export async function saveOverrideAction(o: OverrideInput): Promise<{ error?: string }> {
  await requireAdmin();
  const db = await createClient();
  const isDefault = o.required === null && o.isWeekend === null && o.locked.length === 0 && o.forbidden.length === 0;
  const { error } = isDefault
    ? await db.from('night_overrides').delete().eq('term_id', o.termId).eq('date', o.date)
    : await db.from('night_overrides').upsert({
        term_id: o.termId,
        date: o.date,
        required_count: o.required,
        is_weekend: o.isWeekend,
        locked_user_ids: o.locked,
        forbidden_user_ids: o.forbidden.filter((id) => !o.locked.includes(id)),
      });
  if (error) return { error: error.message };
  revalidatePath(`/admin/terms/${o.termId}`, 'layout');
  return {};
}

export async function setMembershipAction(form: FormData): Promise<void> {
  await requireAdmin();
  const db = await createClient();
  const termId = String(form.get('termId'));
  const userId = String(form.get('userId'));
  const op = String(form.get('op'));
  if (op === 'add') await db.from('term_members').upsert({ term_id: termId, user_id: userId, is_participating: true });
  else if (op === 'remove') await db.from('term_members').delete().eq('term_id', termId).eq('user_id', userId);
  else if (op === 'sit-out' || op === 'participate') {
    await db.from('term_members').update({ is_participating: op === 'participate' }).eq('term_id', termId).eq('user_id', userId);
  } else if (op === 'unsubmit') {
    await db.from('term_members').update({ submitted_at: null }).eq('term_id', termId).eq('user_id', userId);
  }
  revalidatePath(`/admin/terms/${termId}`, 'layout');
}


// ------------------------------------------------------------------ calendar

export type CalendarInput = {
  termId: string;
  breaks: NamedRange[];
  finalsRanges: NamedRange[];
  shiftHours: string;
  finalsShiftHours: string;
};

const cleanRanges = (xs: NamedRange[]): NamedRange[] =>
  xs.slice(0, 30).map((r) => ({ name: String(r.name ?? '').trim().slice(0, 60), start: String(r.start ?? ''), end: String(r.end ?? '') }));

/** Academic breaks (not scheduled), finals weeks (flagged), and the shift hours shown to RAs. */
export async function saveCalendarAction(input: CalendarInput): Promise<{ error?: string; ok?: string }> {
  await requireAdmin();
  const db = await createClient();
  const term = await loadTerm(db, input.termId);
  if (!term) return { error: 'Term not found.' };
  const breaks = cleanRanges(input.breaks);
  const finalsRanges = cleanRanges(input.finalsRanges);
  const problems = [...checkRanges(breaks, 'Break'), ...checkRanges(finalsRanges, 'Finals week')];
  if (problems.length) return { error: problems.join(' ') };
  const shiftHours = String(input.shiftHours ?? '').trim().slice(0, 30);
  const finalsShiftHours = String(input.finalsShiftHours ?? '').trim().slice(0, 30);
  if (!shiftHours || !finalsShiftHours) return { error: 'Enter the shift hours (for example 8pm–8am).' };
  for (const [what, text] of [['Usual shift hours', shiftHours], ['Finals-week shift hours', finalsShiftHours]] as const) {
    if (!parseShiftHours(text)) return { error: `${what} "${text}" can't be read. Use a form like 8pm–8am or 5pm-8am.` };
  }
  const current = termSettingsOf(term);
  const { error } = await db
    .from('terms')
    .update({ settings: settingsToJson({ ...current, breaks, finalsRanges, shiftHours, finalsShiftHours }) })
    .eq('id', input.termId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/terms/${input.termId}`, 'layout');
  return { ok: 'Saved. Break nights are no longer scheduled; finals nights are flagged for RAs.' };
}

/**
 * Set how many RAs a night needs (2+ for a double night, e.g. the first football game),
 * or null to go back to the default. Locks and forbids on that night are kept.
 */
export async function setDoubleNightAction(input: { termId: string; date: string; count: number | null }): Promise<{ error?: string }> {
  await requireAdmin();
  const db = await createClient();
  const term = await loadTerm(db, input.termId);
  if (!term) return { error: 'Term not found.' };
  if (!isValidISODate(input.date) || input.date < term.start_date || input.date > term.end_date) {
    return { error: `Pick a date between ${term.start_date} and ${term.end_date}.` };
  }
  if (input.count !== null && (!Number.isInteger(input.count) || input.count < 2 || input.count > 6)) {
    return { error: 'A double night needs 2 to 6 RAs.' };
  }
  const { data: existing } = await db.from('night_overrides').select('*').eq('term_id', input.termId).eq('date', input.date).maybeSingle();
  const keepsOthers = !!existing && (existing.is_weekend !== null || existing.locked_user_ids.length > 0 || existing.forbidden_user_ids.length > 0);
  const { error } =
    input.count === null && !keepsOthers
      ? await db.from('night_overrides').delete().eq('term_id', input.termId).eq('date', input.date)
      : await db.from('night_overrides').upsert({
          term_id: input.termId,
          date: input.date,
          required_count: input.count,
          is_weekend: existing?.is_weekend ?? null,
          locked_user_ids: existing?.locked_user_ids ?? [],
          forbidden_user_ids: existing?.forbidden_user_ids ?? [],
        });
  if (error) return { error: error.message };
  revalidatePath(`/admin/terms/${input.termId}`, 'layout');
  return {};
}
