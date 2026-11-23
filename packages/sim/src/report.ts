/** Simulation report (spec 10.3): computed as data, then formatted for the terminal. */
import { dayNumber, formatDate, type EngineOutput } from '@ra/engine';
import { PERSONA_LABELS, PERSONAS, type Persona } from './personas';
import type { Simulation } from './simulate';

export type RaRow = {
  name: string;
  persona: Persona;
  shifts: number;
  weekend: number;
  tops: number;
  backups: number;
  neutrals: number;
  extra: boolean;
  comment: string | null;
  rulesMet: number;
  rulesTotal: number;
};

export type CommentEffect = {
  rules: number;
  met: number;
  partial: number;
  missed: number;
  /** Rank the winning schedule had by base score alone (1 = comments didn't change the pick). */
  winnerBaseRank: number;
  /** Comment points of the winner vs. the best-by-base-score schedule. */
  commentPointsWinner: number;
  commentPointsBaseBest: number;
  /** Rules met by the best-by-base-score schedule (what you'd get without comments). */
  metWithoutComments: number;
  /** Base-score points given up to satisfy comments. */
  baseCost: number;
};

export type SimReport = {
  ras: number;
  nights: number;
  weekendSlots: number;
  firstNight: string;
  lastNight: string;
  contention: number;
  seed: number;
  personas: Record<Persona, number>;
  hotNights: string[];
  /** Nights skipped because of academic breaks / excluded dates. */
  excludedNights: number;
  finalsNights: number;
  doubleNights: string[];
  submissionsWithErrors: number;
  submissionsWithWarnings: number;
  feasible: boolean;
  problems: string[];
  warnings: string[];
  runs: number;
  failedRuns: number;
  durationMs: number;
  poolSize: number;
  shortlistSize: number;
  /** Mean fraction of nights that differ between shortlisted schedules. */
  diversity: number;
  best: null | {
    score: number;
    shifts: number;
    topsGranted: number;
    /** Share of all shifts that were someone's top pick. */
    topPct: number;
    avgTopsPerRa: number;
    minTops: number;
    minTopsNames: string[];
    backupPct: number;
    neutralPct: number;
    extraShiftNames: string[];
  };
  shortlistScoreRange: [number, number] | null;
  byPersona: { persona: Persona; ras: number; avgTopPct: number }[];
  commentRules: number;
  comments: CommentEffect | null;
  rows: RaRow[];
};

export function buildReport(sim: Simulation, out: EngineOutput): SimReport {
  const personas = Object.fromEntries(PERSONAS.map((p) => [p, 0])) as Record<Persona, number>;
  for (const r of sim.ras) personas[r.persona]++;
  const best = out.schedules[0];
  const rows: RaRow[] = sim.ras.map((r) => {
    const s = best?.perRa[r.id];
    return {
      name: r.firstName,
      persona: r.persona,
      shifts: s?.shifts ?? 0,
      weekend: s?.weekendShifts ?? 0,
      tops: s?.topsGranted ?? 0,
      backups: s?.backupsGranted ?? 0,
      neutrals: s?.neutrals ?? 0,
      extra: s?.extraShift ?? false,
      comment: r.comment,
      rulesMet: best?.ruleResults.filter((x) => x.raId === r.id && x.status === 'met').length ?? 0,
      rulesTotal: best?.ruleResults.filter((x) => x.raId === r.id).length ?? 0,
    };
  });

  let bestSummary: SimReport['best'] = null;
  if (best) {
    const shifts = rows.reduce((a, r) => a + r.shifts, 0);
    const tops = rows.reduce((a, r) => a + r.tops, 0);
    const minTops = Math.min(...rows.map((r) => r.tops));
    bestSummary = {
      score: best.totalScore,
      shifts,
      topsGranted: tops,
      topPct: tops / shifts,
      avgTopsPerRa: tops / rows.length,
      minTops,
      minTopsNames: rows.filter((r) => r.tops === minTops).map((r) => r.name),
      backupPct: rows.reduce((a, r) => a + r.backups, 0) / shifts,
      neutralPct: rows.reduce((a, r) => a + r.neutrals, 0) / shifts,
      extraShiftNames: rows.filter((r) => r.extra).map((r) => r.name),
    };
  }

  const byPersona = PERSONAS.filter((p) => personas[p] > 0).map((persona) => {
    const rs = rows.filter((r) => r.persona === persona);
    const shifts = rs.reduce((a, r) => a + r.shifts, 0);
    return { persona, ras: rs.length, avgTopPct: shifts ? rs.reduce((a, r) => a + r.tops, 0) / shifts : 0 };
  });

  const scores = out.schedules.map((s) => s.totalScore);
  const baseBest = out.schedules.find((s) => s.baseRank === 1);
  const comments: CommentEffect | null =
    best && baseBest
      ? {
          rules: best.ruleResults.length,
          met: best.rulesMet,
          partial: best.rulesPartial,
          missed: best.rulesMissed,
          winnerBaseRank: best.baseRank,
          commentPointsWinner: best.commentScore,
          commentPointsBaseBest: baseBest.commentScore,
          metWithoutComments: baseBest.rulesMet,
          baseCost: baseBest.baseScore - best.baseScore,
        }
      : null;
  return {
    ras: sim.ras.length,
    nights: sim.nights.length,
    weekendSlots: sim.nights.reduce((a, n) => a + (n.isWeekend ? n.required : 0), 0),
    firstNight: sim.nights[0]?.date ?? '',
    lastNight: sim.nights[sim.nights.length - 1]?.date ?? '',
    contention: sim.options.contention,
    seed: sim.options.seed,
    personas,
    hotNights: sim.hotNights,
    excludedNights: dayCount(sim.term.startDate, sim.term.endDate) - sim.nights.length,
    finalsNights: sim.nights.filter((n) => n.finals).length,
    doubleNights: sim.doubleNights,
    submissionsWithErrors: sim.ras.filter((r) => r.check.errors.length > 0).length,
    submissionsWithWarnings: sim.ras.filter((r) => r.check.warnings.length > 0).length,
    feasible: out.feasibility.ok,
    problems: out.feasibility.problems,
    warnings: out.feasibility.warnings,
    runs: out.stats.runs,
    failedRuns: out.stats.failedRuns,
    durationMs: out.stats.durationMs,
    poolSize: out.stats.poolSize,
    shortlistSize: out.schedules.length,
    diversity: out.stats.shortlistDiversity,
    best: bestSummary,
    shortlistScoreRange: scores.length ? [Math.min(...scores), Math.max(...scores)] : null,
    byPersona,
    commentRules: sim.input.ras.reduce((a, r) => a + r.rules.filter((x) => x.type !== 'note_only').length, 0),
    comments,
    rows,
  };
}

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;

export function formatReport(r: SimReport, opts: { details?: boolean } = {}): string {
  const L: string[] = [];
  L.push(`RA On-Call Simulator: ${r.ras} RAs · ${r.nights} nights (${fmt(r.firstNight)} – ${fmt(r.lastNight)}) · contention ${r.contention} · seed ${r.seed}`);
  L.push('');
  L.push(
    'Personas:  ' +
      PERSONAS.filter((p) => r.personas[p] > 0)
        .map((p) => `${r.personas[p]} ${PERSONA_LABELS[p].toLowerCase()}`)
        .join(' · '),
  );
  L.push(`Hot nights: ${r.hotNights.map(fmt).join(', ') || 'none'}`);
  L.push(
    `Calendar:   ${r.excludedNights} night(s) skipped for breaks · ${r.finalsNights} finals-week night(s) · ` +
      `${r.doubleNights.length ? `two-RA nights: ${r.doubleNights.map(fmt).join(', ')}` : 'no two-RA nights'}`,
  );
  L.push(
    `Fake submissions: ${r.ras - r.submissionsWithErrors}/${r.ras} pass form validation` +
      (r.submissionsWithWarnings ? ` (${r.submissionsWithWarnings} with back-to-back warnings)` : ''),
  );
  L.push('');
  if (!r.feasible) {
    L.push('Feasible?  NO, pre-flight check failed:');
    for (const p of r.problems) L.push(`  ✗ ${p}`);
    return L.join('\n');
  }
  L.push('Feasible?  yes');
  for (const w of r.warnings) L.push(`  ! ${w}`);
  L.push(
    `Generator:  ${r.runs} runs (${r.failedRuns} failed) in ${(r.durationMs / 1000).toFixed(1)} s · ` +
      `pool ${r.poolSize} · shortlist ${r.shortlistSize}`,
  );
  L.push(`Diversity:  shortlisted schedules differ on ${pct(r.diversity)} of nights on average`);
  if (!r.best) {
    L.push('No valid schedule found. Try a larger time budget or more runs.');
    return L.join('\n');
  }
  const b = r.best;
  L.push('');
  L.push(`Best schedule (score ${b.score.toFixed(0)}${r.shortlistScoreRange ? `; shortlist ${r.shortlistScoreRange[0].toFixed(0)}–${r.shortlistScoreRange[1].toFixed(0)}` : ''})`);
  L.push(
    `  Top picks granted:  ${b.topsGranted}/${b.shifts} shifts (${pct(b.topPct)}) · avg ${b.avgTopsPerRa.toFixed(1)} per RA · ` +
      `min ${b.minTops} (${b.minTopsNames.join(', ')})`,
  );
  L.push(`  Backups granted:    ${pct(b.backupPct)} of shifts`);
  L.push(`  Neutral nights:     ${pct(b.neutralPct)} of shifts`);
  if (b.extraShiftNames.length) L.push(`  Extra shift:        ${b.extraShiftNames.join(', ')}`);
  const c = r.comments;
  if (c && c.rules > 0) {
    L.push(
      `  Comment rules:      ${pct(c.met / c.rules)} fully met · ${pct(c.partial / c.rules)} partly met · ` +
        `${pct(c.missed / c.rules)} missed (${c.rules} rules)`,
    );
    L.push(
      c.winnerBaseRank === 1
        ? `  Comment re-rank:    the best base-score schedule also scored best on comments`
        : `  Comment re-rank:    moved #${c.winnerBaseRank} (by base score) to the top: rules met ` +
            `${c.metWithoutComments} → ${c.met}, comment points ${c.commentPointsBaseBest.toFixed(0)} → ` +
            `${c.commentPointsWinner.toFixed(0)}, base score −${c.baseCost.toFixed(0)}`,
    );
  } else {
    L.push('  Comment rules:      none');
  }
  L.push('');
  L.push('Top-pick rate by persona:');
  for (const p of r.byPersona) {
    L.push(`  ${PERSONA_LABELS[p.persona].padEnd(16)} ${String(p.ras).padStart(2)} RAs  ${pct(p.avgTopPct).padStart(4)}`);
  }
  if (opts.details) {
    L.push('');
    L.push('Name        Persona          Shifts  Wknd  Top  Backup  Neutral  Rules  Comment');
    for (const row of r.rows) {
      L.push(
        `${row.name.padEnd(11)} ${PERSONA_LABELS[row.persona].padEnd(16)} ${String(row.shifts).padStart(4)}${row.extra ? '*' : ' '}` +
          ` ${String(row.weekend).padStart(5)} ${String(row.tops).padStart(4)} ${String(row.backups).padStart(7)}` +
          ` ${String(row.neutrals).padStart(8)}  ${(row.rulesTotal ? `${row.rulesMet}/${row.rulesTotal}` : '').padEnd(5)}  ${row.comment ?? ''}`,
      );
    }
    if (r.rows.some((x) => x.extra)) L.push('* carries an extra shift');
  }
  return L.join('\n');
}

function fmt(d: string): string {
  return d ? formatDate(d) : '?';
}

function dayCount(start: string, end: string): number {
  return dayNumber(end) - dayNumber(start) + 1;
}
