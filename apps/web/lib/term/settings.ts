/**
 * Term settings live in terms.settings (JSON, the engine's TermSettings). The
 * date columns on the row are the source of truth for dates; everything else
 * falls back to the engine's defaults, so older terms keep working when new
 * settings are added.
 */
import {
  buildNights,
  defaultTermSettings,
  type EngineInput,
  type NightOverride,
  type RaInput,
  type Rule,
  type TermSettings,
  toEngineSettings,
} from '@ra/engine';
import type { Database, Json } from '@/lib/database.types';

export type TermRow = Pick<
  Database['public']['Tables']['terms']['Row'],
  'id' | 'name' | 'start_date' | 'end_date' | 'submission_deadline' | 'status' | 'settings' | 'is_sandbox'
>;
export type OverrideRow = Pick<
  Database['public']['Tables']['night_overrides']['Row'],
  'date' | 'required_count' | 'is_weekend' | 'locked_user_ids' | 'forbidden_user_ids'
>;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

function deepMerge<T>(base: T, patch: unknown): T {
  if (!isObj(base) || !isObj(patch)) return (patch === undefined ? base : (patch as T));
  const out: Obj = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    out[k] = isObj(out[k]) && isObj(v) ? deepMerge(out[k], v) : v;
  }
  return out as T;
}

export function termSettingsOf(term: Pick<TermRow, 'start_date' | 'end_date' | 'submission_deadline' | 'settings'>): TermSettings {
  const merged = deepMerge(defaultTermSettings(term.start_date, term.end_date), term.settings ?? {});
  return { ...merged, startDate: term.start_date, endDate: term.end_date, submissionDeadline: term.submission_deadline };
}

/** What gets stored in terms.settings (dates live in their own columns). */
export function settingsToJson(s: TermSettings): NonNullable<Json> {
  const { startDate: _a, endDate: _b, submissionDeadline: _c, ...rest } = s;
  return JSON.parse(JSON.stringify(rest)) as NonNullable<Json>;
}

export function overridesOf(rows: OverrideRow[]): NightOverride[] {
  return rows.map((o) => ({
    date: o.date,
    ...(o.required_count === null ? {} : { required: o.required_count }),
    ...(o.is_weekend === null ? {} : { isWeekend: o.is_weekend }),
    lockedRaIds: o.locked_user_ids ?? [],
    forbiddenRaIds: o.forbidden_user_ids ?? [],
  }));
}

export function nightsOf(term: TermRow, overrides: OverrideRow[]) {
  return buildNights(termSettingsOf(term), overridesOf(overrides));
}

/** Whether RAs can still edit their submission right now. */
export function submissionsOpen(term: Pick<TermRow, 'status' | 'submission_deadline'>, now = new Date()): boolean {
  return term.status === 'collecting' && (!term.submission_deadline || now < new Date(term.submission_deadline));
}

export type MemberData = {
  id: string;
  name: string;
  top: string[];
  backup: string[];
  blackout: string[];
  rules: Rule[];
};

/** Assemble the engine contract (spec section 9) from database rows. */
export function buildEngineInput(term: TermRow, overrides: OverrideRow[], members: MemberData[], seed: number): EngineInput {
  const settings = termSettingsOf(term);
  const nights = buildNights(settings, overridesOf(overrides));
  const memberIds = new Set(members.map((m) => m.id));
  // Locks/forbids can only refer to RAs in this run.
  for (const n of nights) {
    n.lockedRaIds = n.lockedRaIds.filter((id) => memberIds.has(id));
    n.forbiddenRaIds = n.forbiddenRaIds.filter((id) => memberIds.has(id));
  }
  const ras: RaInput[] = members.map((m) => ({ ...m }));
  const engine = toEngineSettings(settings, seed);
  engine.extraShiftPins = engine.extraShiftPins.filter((id) => memberIds.has(id));
  return { nights, ras, settings: engine };
}
