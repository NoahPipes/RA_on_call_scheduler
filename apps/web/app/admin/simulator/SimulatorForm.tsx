'use client';

import type { SimOptions } from '@ra/sim';
import { useRef, useState, useTransition } from 'react';
import { btnPrimary, btnSecondary, card, input, label } from '@/components/ui';
import { createSandboxAction } from './actions';

export function SimulatorForm() {
  const [opts, setOpts] = useState<SimOptions>({ ras: 16, weeks: 16, extraDays: 0, contention: 0.5, seed: 42, start: '2026-08-24' });
  const [report, setReport] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const worker = useRef<Worker | null>(null);
  const set = (k: keyof SimOptions, v: number | string) => setOpts({ ...opts, [k]: v });

  const quick = () => {
    setReport(null);
    setProgress(0);
    worker.current?.terminate();
    const w = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e: MessageEvent<{ type: 'progress'; fraction: number } | { type: 'done'; text: string }>) => {
      if (e.data.type === 'progress') setProgress(e.data.fraction);
      else {
        setReport(e.data.text);
        setProgress(null);
        w.terminate();
      }
    };
    w.postMessage({ type: 'start', opts: { ...opts, engine: { timeBudgetMs: 10_000 } } });
  };

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="grid gap-3 md:grid-cols-3">
          <label className={label}>Fake RAs<input type="number" min={2} max={40} value={opts.ras} onChange={(e) => set('ras', Number(e.target.value))} className={input} /></label>
          <label className={label}>Weeks<input type="number" min={1} max={30} value={opts.weeks} onChange={(e) => set('weeks', Number(e.target.value))} className={input} /></label>
          <label className={label}>Extra days<input type="number" min={0} max={6} value={opts.extraDays} onChange={(e) => set('extraDays', Number(e.target.value))} className={input} /></label>
          <label className={label}>First night<input type="date" value={opts.start} onChange={(e) => set('start', e.target.value)} className={input} /></label>
          <label className={label}>Seed<input type="number" value={opts.seed} onChange={(e) => set('seed', Number(e.target.value))} className={input} /></label>
          <label className={label}>
            Contention: {opts.contention.toFixed(2)} ({opts.contention < 0.3 ? 'everyone wants different nights' : opts.contention > 0.7 ? 'everyone fights over the same nights' : 'some overlap'})
            <input type="range" min={0} max={1} step={0.05} value={opts.contention} onChange={(e) => set('contention', Number(e.target.value))} className="mt-3 block w-full" />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} onClick={quick} disabled={progress !== null}>Quick report (10 s)</button>
          <button
            type="button"
            className={btnSecondary}
            disabled={pending}
            onClick={() => start(async () => {
              const r = await createSandboxAction(opts);
              if (r?.error) setError(r.error);
            })}
          >
            {pending ? 'Creating…' : 'Create sandbox term'}
          </button>
        </div>
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        {progress !== null && (
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-200" role="progressbar">
            <div className="h-full bg-brand" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
      </section>
      {report && <pre className={`${card} overflow-x-auto whitespace-pre text-xs leading-relaxed`}>{report}</pre>}
    </div>
  );
}
