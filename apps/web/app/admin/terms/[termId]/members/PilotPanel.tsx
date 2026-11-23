'use client';

import { useState, useTransition } from 'react';
import { btnPrimary, btnSecondary, card, input, label } from '@/components/ui';
import { fillWithFakeRasAction, removeFakeRasAction, type PilotResult } from './pilot-actions';

export function PilotPanel({ termId, real, fake }: { termId: string; real: number; fake: number }) {
  const [total, setTotal] = useState(Math.max(16, real + fake));
  const [contention, setContention] = useState(0.5);
  const [seed, setSeed] = useState(42);
  const [res, setRes] = useState<PilotResult | null>(null);
  const [pending, start] = useTransition();
  const needed = Math.max(0, total - real);
  return (
    <section className={card}>
      <h2 className="font-semibold">Pilot: a few real RAs, the rest fake</h2>
      <p className="mt-1 text-sm text-slate-600">
        Test with only a few real RAs and let fake RAs fill the other spots, so the schedule and every screen behave as in a full term. Fake RAs can&apos;t sign in and never get email.
        The fakes follow this term&apos;s own calendar (breaks, finals, two-RA nights) and are submitted already.
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-slate-700">
        <li>Add the real RAs on the Roster page and to this term (below).</li>
        <li>Choose the total headcount, then <b>Fill with fake RAs</b>. This must happen <b>before</b> real RAs fill their forms: the number of picks each RA is asked for depends on the total.</li>
        <li>Set the term to <b>Collecting</b> so the real RAs can submit. Give them a sign-in code (Roster page) or email.</li>
        <li>When they are done, <b>Generate</b>. Everything works the same as in a full term.</li>
      </ol>
      <p className="mt-3 text-sm">
        Now: <b>{real}</b> real RA{real === 1 ? '' : 's'} + <b>{fake}</b> fake.
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <label className={label}>
          Total RAs in this term
          <input type="number" min={2} max={40} value={total} onChange={(e) => setTotal(Number(e.target.value))} className={input} />
        </label>
        <label className={label}>
          Contention: {contention.toFixed(2)}
          <input type="range" min={0} max={1} step={0.05} value={contention} onChange={(e) => setContention(Number(e.target.value))} className="mt-3 block w-full" />
        </label>
        <label className={label}>
          Seed
          <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))} className={input} />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={btnPrimary}
          disabled={pending || needed < 0}
          onClick={() => {
            if (real > 0 && !window.confirm('This replaces any fake RAs already in the term. If real RAs have already submitted forms, their required pick counts may change. Continue?')) return;
            start(async () => setRes(await fillWithFakeRasAction({ termId, totalRas: total, contention, seed })));
          }}
        >
          {pending ? 'Working…' : `Fill with ${needed} fake RA${needed === 1 ? '' : 's'}`}
        </button>
        <button type="button" className={btnSecondary} disabled={pending || fake === 0} onClick={() => start(async () => setRes(await removeFakeRasAction(termId)))}>
          Remove all fake RAs
        </button>
      </div>
      {res?.error && <p role="alert" className="mt-3 text-sm text-red-700">{res.error}</p>}
      {res?.message && <p role="status" className="mt-3 text-sm text-green-800">{res.message}</p>}
    </section>
  );
}
