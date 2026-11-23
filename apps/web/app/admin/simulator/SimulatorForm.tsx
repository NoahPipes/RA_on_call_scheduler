'use client';

import { ACADEMIC_PRESETS, findPreset, isValidISODate, type Progress } from '@ra/engine';
import type { SimOptions } from '@ra/sim';
import { useRef, useState, useTransition } from 'react';
import { LiveStats } from '@/components/LiveStats';
import { btnPrimary, btnSecondary, card, input, label } from '@/components/ui';
import { createSandboxAction } from './actions';

export function SimulatorForm() {
  const [opts, setOpts] = useState<SimOptions>({
    ras: 16,
    weeks: 16,
    extraDays: 0,
    contention: 0.5,
    seed: 42,
    start: '2026-08-24',
    preset: '',
    doubleFirstGame: true,
  });
  const [doubleText, setDoubleText] = useState('');
  const [report, setReport] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [live, setLive] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const worker = useRef<Worker | null>(null);
  const set = (k: keyof SimOptions, v: number | string | boolean) => setOpts({ ...opts, [k]: v });
  const preset = findPreset(opts.preset);

  /** Options for the run: an empty preset means "no preset", and the typed dates become a list. */
  const readOptions = (): { value?: SimOptions; error?: string } => {
    const dates = doubleText.split(/[\s,;]+/).filter(Boolean);
    const bad = dates.find((d) => !isValidISODate(d));
    if (bad) return { error: `"${bad}" isn't a date. Use the form 2026-09-05, separated by commas.` };
    return { value: { ...opts, preset: opts.preset || undefined, doubleDates: dates } };
  };

  const quick = () => {
    const o = readOptions();
    if (!o.value) return setError(o.error ?? null);
    setError(null);
    setReport(null);
    setLive(null);
    setProgress(0);
    worker.current?.terminate();
    const w = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e: MessageEvent<{ type: 'progress'; progress: Progress } | { type: 'done'; text: string }>) => {
      if (e.data.type === 'progress') {
        setProgress(e.data.progress.fraction);
        setLive(e.data.progress);
      }
      else {
        setReport(e.data.text);
        setProgress(null);
        w.terminate();
      }
    };
    w.postMessage({ type: 'start', opts: { ...o.value, engine: { timeBudgetMs: 10_000 } } });
  };

  return (
    <div className="space-y-4">
      <section className={card}>
        <label className={label}>
          Academic calendar
          <select className={input} value={opts.preset ?? ''} onChange={(e) => set('preset', e.target.value)}>
            <option value="">None: use the dates below</option>
            {ACADEMIC_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {preset && (
          <p className="mt-2 rounded-xl bg-sky-50 p-3 text-xs text-sky-900">
            Uses {preset.start} → {preset.end}. Not scheduled: {preset.breaks.map((b) => `${b.name} (${b.start} → ${b.end})`).join(', ')}. Finals week (longer shift, flagged):{' '}
            {preset.finalsRanges.map((f) => `${f.start} → ${f.end}`).join(', ')}.
          </p>
        )}
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <label className={label}>Fake RAs<input type="number" min={2} max={40} value={opts.ras} onChange={(e) => set('ras', Number(e.target.value))} className={input} /></label>
          <label className={label}>Weeks<input type="number" min={1} max={30} value={opts.weeks} disabled={!!preset} onChange={(e) => set('weeks', Number(e.target.value))} className={`${input} disabled:opacity-50`} /></label>
          <label className={label}>Extra days<input type="number" min={0} max={6} value={opts.extraDays} disabled={!!preset} onChange={(e) => set('extraDays', Number(e.target.value))} className={`${input} disabled:opacity-50`} /></label>
          <label className={label}>First night<input type="date" value={opts.start} disabled={!!preset} onChange={(e) => set('start', e.target.value)} className={`${input} disabled:opacity-50`} /></label>
          <label className={label}>Seed<input type="number" value={opts.seed} onChange={(e) => set('seed', Number(e.target.value))} className={input} /></label>
          <label className={label}>
            Contention: {opts.contention.toFixed(2)} ({opts.contention < 0.3 ? 'everyone wants different nights' : opts.contention > 0.7 ? 'everyone fights over the same nights' : 'some overlap'})
            <input type="range" min={0} max={1} step={0.05} value={opts.contention} onChange={(e) => set('contention', Number(e.target.value))} className="mt-3 block w-full" />
          </label>
        </div>

        <fieldset className="mt-4 rounded-xl bg-slate-50 p-3">
          <legend className="px-1 text-sm font-medium">Two-RA nights</legend>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={!!opts.doubleFirstGame} onChange={(e) => set('doubleFirstGame', e.target.checked)} />
            The first home football game (the first &quot;game&quot; Saturday) needs two RAs
          </label>
          <label className={`${label} mt-2`}>
            More two-RA nights (optional, dates like 2026-09-05, comma-separated)
            <input className={input} value={doubleText} onChange={(e) => setDoubleText(e.target.value)} placeholder="2026-08-29, 2026-10-10" />
          </label>
        </fieldset>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} onClick={quick} disabled={progress !== null}>Quick report (10 s)</button>
          <button
            type="button"
            className={btnSecondary}
            disabled={pending}
            onClick={() => start(async () => {
              const o = readOptions();
              if (!o.value) return setError(o.error ?? null);
              setError(null);
              const r = await createSandboxAction(o.value);
              if (r?.error) setError(r.error);
            })}
          >
            {pending ? 'Creating…' : 'Create sandbox term'}
          </button>
        </div>
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        {progress !== null && (
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-200" role="progressbar">
            <div className="h-full bg-gold" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
        {live && <LiveStats progress={live} />}
      </section>
      {report && <pre className={`${card} overflow-x-auto whitespace-pre text-xs leading-relaxed`}>{report}</pre>}
    </div>
  );
}
