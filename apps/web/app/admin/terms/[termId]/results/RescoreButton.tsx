'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { btnSecondary } from '@/components/ui';
import { rescoreRunAction } from '../run-actions';

/** Has the AI score every schedule of a run's comments again, then re-orders the run. */
export function RescoreButton({ runId }: { runId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button
        type="button"
        className={btnSecondary}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setMsg(null);
            const r = await rescoreRunAction(runId);
            setMsg('error' in r && r.error ? r.error : ('warning' in r && r.warning) || 'Comments re-scored.');
            router.refresh();
          })
        }
      >
        {pending ? 'Scoring comments…' : 'Re-score comments with AI'}
      </button>
      {msg && <span role="status" className="text-sm text-slate-700">{msg}</span>}
    </div>
  );
}
