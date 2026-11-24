/** Browser side: score a run's schedules a few at a time, reporting progress, then ask the server to re-rank. */
export const SCORE_CONCURRENCY = 10;

export type ScoreProgress = { done: number; total: number; failed: number };

export async function scoreSchedulesInBrowser(
  termId: string,
  scheduleIds: string[],
  onProgress: (p: ScoreProgress) => void,
  opts: { keepOnFailure?: boolean; concurrency?: number } = {},
): Promise<{ failed: number; firstError: string | null }> {
  const progress: ScoreProgress = { done: 0, total: scheduleIds.length, failed: 0 };
  let firstError: string | null = null;
  let next = 0;
  onProgress({ ...progress });
  const worker = async () => {
    for (let i = next++; i < scheduleIds.length; i = next++) {
      try {
        const res = await fetch(`/admin/terms/${termId}/results/score`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ scheduleId: scheduleIds[i], keepOnFailure: opts.keepOnFailure ?? false }),
        });
        const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string | null } | null;
        if (!res.ok || !body?.ok) {
          progress.failed++;
          firstError ??= body?.error ?? `The server answered ${res.status}.`;
        }
      } catch (e) {
        progress.failed++;
        firstError ??= e instanceof Error ? e.message : 'Network error.';
      }
      progress.done++;
      onProgress({ ...progress });
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.concurrency ?? SCORE_CONCURRENCY, scheduleIds.length) }, worker));
  return { failed: progress.failed, firstError };
}
