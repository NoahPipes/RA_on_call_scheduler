/** Everything shown about one schedule, computed by the engine's own scorers. Works in browser and server. */
import { scoreComments, scoreSchedule, validate, type Assignments, type EngineInput } from '@ra/engine';

export function summarize(input: EngineInput, assignments: Assignments) {
  const { breakdown, perRa } = scoreSchedule(input, assignments);
  const comments = scoreComments(input, assignments);
  const violations = validate(input, assignments);
  const stats = Object.values(perRa);
  const tops = stats.reduce((a, r) => a + r.topsGranted, 0);
  return {
    breakdown,
    perRa,
    comments,
    violations,
    baseScore: breakdown.total,
    commentScore: comments.commentScore,
    totalScore: breakdown.total + comments.commentScore,
    topsGranted: tops,
    minTops: stats.length ? Math.min(...stats.map((r) => r.topsGranted)) : 0,
    backups: stats.reduce((a, r) => a + r.backupsGranted, 0),
    neutrals: stats.reduce((a, r) => a + r.neutrals, 0),
  };
}
export type ScheduleSummary = ReturnType<typeof summarize>;

/** Nights where two schedules put different RAs. */
export function differingNights(a: Assignments, b: Assignments): Set<string> {
  const out = new Set<string>();
  for (const d of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = [...(a[d] ?? [])].sort().join(',');
    const y = [...(b[d] ?? [])].sort().join(',');
    if (x !== y) out.add(d);
  }
  return out;
}
