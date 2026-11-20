'use client';

import { useState, useTransition } from 'react';
import { btnSecondary } from '@/components/ui';
import { sendTermEmailsAction, type EmailKind } from './actions';

export function EmailButtons({ termId, published, unsubmitted, total }: { termId: string; published: boolean; unsubmitted: number; total: number }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = (kind: EmailKind, label: string, count: number) => {
    if (!window.confirm(`Send the ${label} email to ${count} RA(s)?`)) return;
    start(async () => setMsg((await sendTermEmailsAction(termId, kind)).message));
  };
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnSecondary} disabled={pending} onClick={() => send('invite', 'invite', total)}>Send invites ({total})</button>
        <button type="button" className={btnSecondary} disabled={pending || unsubmitted === 0} onClick={() => send('reminder', 'reminder', unsubmitted)}>Remind non-submitters ({unsubmitted})</button>
        <button type="button" className={btnSecondary} disabled={pending || !published} onClick={() => send('published', '"schedule is live"', total)}>Announce published schedule ({total})</button>
      </div>
      {msg && <p role="status" className="mt-2 text-sm">{msg}</p>}
    </div>
  );
}
