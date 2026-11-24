'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { btnSecondary } from '@/components/ui';
import { scoreSchedulesInBrowser } from '@/lib/comments/score-client';
import { rerankRunAction } from '../run-actions';

/** Has the AI score every schedule of a run's comments again (showing progress), then re-orders the run. */
export function RescoreButton({ termId, runId, scheduleIds }: { termId: string; runId: string; scheduleIds: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    const r = await scoreSchedulesInBrowser(termId, scheduleIds, (p) => setMsg(`Scoring comments with AI: ${p.done} of ${p.total}…${p.failed ? ` (${p.failed} failed)` : ''}`), { keepOnFailure: true });
    await rerankRunAction(runId);
    setMsg(r.failed ? `Done, but ${r.failed} of ${scheduleIds.length} could not be scored (${r.firstError ?? 'unknown reason'}); their earlier scores were kept.` : `Comments re-scored for ${scheduleIds.length} schedules.`);
    setBusy(false);
    router.refresh();
  };
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button type="button" className={btnSecondary} disabled={busy || scheduleIds.length === 0} onClick={run}>
        {busy ? 'Scoring comments…' : 'Re-score comments with AI'}
      </button>
      {msg && <span role="status" className="text-sm text-slate-700">{msg}</span>}
    </div>
  );
}
