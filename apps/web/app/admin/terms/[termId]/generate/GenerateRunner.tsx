'use client';

import { preflight, type EngineInput, type EngineOutput, type Progress, type TermSettings } from '@ra/engine';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LiveStats } from '@/components/LiveStats';
import { btnPrimary, btnSecondary, card, input as inputCls } from '@/components/ui';
import { scoreSchedulesInBrowser } from '@/lib/comments/score-client';
import { freshEngineInputAction, rerankRunAction, saveGeneratorSettingsAction, saveRunAction } from '../run-actions';

type Generator = TermSettings['generator'];
type Props = { termId: string; baseInput: EngineInput; generator: Generator; status: string; unsubmitted: number; commentCount: number; aiScoring: boolean };

const WEIGHT_LABELS: [keyof Generator['weights'], string][] = [
  ['topPick', 'Top pick granted (each)'],
  ['backup', 'Backup granted (each)'],
  ['neutral', 'Neutral day assigned (each)'],
  ['fairness', 'Fairness × (max − min top picks)'],
  ['tightSpacing', 'Tight spacing (per pair)'],
  ['tightSpacingDays', 'Tight spacing = shifts this many days apart'],
  ['clumping', 'Clumping (per RA)'],
  ['clumpWindowDays', 'Clumping window (days)'],
  ['clumpMinShifts', 'Clumping = this many shifts in the window'],
  ['commentMultiplier', 'Comment points per strength unit'],
  ['ruleMetAt', 'Rule "met" at satisfaction ≥'],
  ['ruleMissedBelow', 'Rule "missed" below'],
];

/**
 * "Maximize picks": weights that favour top picks and backups over everything else (a bigger reward for
 * each, a harsher penalty for neutral nights, a weak fairness penalty, no spacing or clumping penalties).
 * In tests this moved the totals by only a pick or two: the real limit is how many RAs ask for the same nights.
 */
const MAXIMIZE_PICKS: Partial<Generator['weights']> = { topPick: 20, backup: 6, neutral: -4, fairness: -1, tightSpacing: 0, clumping: 0 };

export function GenerateRunner({ termId, baseInput: initialInput, generator, status, unsubmitted, commentCount, aiScoring }: Props) {
  const router = useRouter();
  // Refreshed from the server each time Generate is clicked, so late submissions are included.
  const [baseInput, setBaseInput] = useState<EngineInput>(initialInput);
  const [gen, setGen] = useState<Generator>(generator);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1_000_000));
  const [progress, setProgress] = useState<Progress | null>(null);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);

  const input: EngineInput = useMemo(
    () => ({ ...baseInput, settings: { ...baseInput.settings, ...gen, seed } }),
    [baseInput, gen, seed],
  );
  const check = useMemo(() => preflight(input), [input]);

  const run = async () => {
    setMessage('Loading everyone\'s latest preferences…');
    setRunning(true);
    setProgress(null);
    const fresh = await freshEngineInputAction(termId);
    if ('error' in fresh) {
      setRunning(false);
      return setMessage(fresh.error);
    }
    setBaseInput(fresh.input);
    const input: EngineInput = { ...fresh.input, settings: { ...fresh.input.settings, ...gen, seed } };
    if (!preflight(input).ok) {
      setRunning(false);
      return setMessage('The latest preferences fail the pre-flight check; see the problems above.');
    }
    setMessage(null);
    const w = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = async (e: MessageEvent<{ type: 'progress'; progress: Progress } | { type: 'done'; output: EngineOutput }>) => {
      if (e.data.type === 'progress') return setProgress(e.data.progress);
      w.terminate();
      const out = e.data.output;
      if (!out.feasibility.ok) {
        setRunning(false);
        return setMessage('Pre-flight failed; see the problems above.');
      }
      if (out.schedules.length === 0) {
        setRunning(false);
        return setMessage(`No valid schedule found in ${out.stats.runs} runs (${out.stats.failedRuns} failed). Try a bigger time budget, or loosen blackouts/locks.`);
      }
      setMessage(`Found ${out.stats.poolSize} distinct schedules; saving the top ${out.schedules.length}…`);
      const res = await saveRunAction(termId, {
        input,
        durationMs: out.stats.durationMs,
        runs: out.stats.runs,
        feasibility: out.feasibility,
        schedules: out.schedules.map((s) => ({ assignments: s.assignments })),
      });
      if ('error' in res && res.error) {
        setRunning(false);
        return setMessage(res.error);
      }
      const changed = 'changed' in res ? (res.changed ?? []) : [];
      if ('runId' in res && res.runId && commentCount > 0 && aiScoring) {
        // The AI scores each schedule's comments, several at a time; the order then follows base + comment points.
        const total = res.scheduleIds?.length ?? 0;
        setMessage(`Scoring comments with AI: 0 of ${total}…`);
        const r = await scoreSchedulesInBrowser(termId, res.scheduleIds ?? [], (p) => setMessage(`Scoring comments with AI: ${p.done} of ${p.total}…${p.failed ? ` (${p.failed} failed)` : ''}`));
        await rerankRunAction(res.runId);
        if (r.failed > 0) {
          setRunning(false);
          setMessage(`Saved, but comments could not be scored for ${r.failed} of ${total} schedules (${r.firstError ?? 'unknown reason'}). Open Results and use “Re-score comments with AI” to retry.`);
          return;
        }
      }
      setRunning(false);
      if (changed.length) {
        setMessage(`Saved, but ${changed.join(', ')} changed their preferences while this run was going, so it used their older ones. Run again to include the changes.`);
        return;
      }
      router.push(`/admin/terms/${termId}/results`);
    };
    w.onerror = (err) => {
      setRunning(false);
      setMessage(`The generator crashed: ${err.message}`);
    };
    w.postMessage({ type: 'start', input });
  };
  const cancel = () => worker.current?.postMessage({ type: 'cancel' });

  const numField = (label: string, value: number, onChange: (n: number) => void, step = 1) => (
    <label className="block text-sm">
      {label}
      <input type="number" step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className={inputCls} />
    </label>
  );

  return (
    <div className="space-y-4">
      {(status === 'collecting' || unsubmitted > 0 || (commentCount > 0 && !aiScoring)) && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {status === 'collecting' && <p>• RAs can still change their preferences. Set the status to “Generating” in Settings to lock them first.</p>}
          {unsubmitted > 0 && <p>• {unsubmitted} RA(s) haven&apos;t submitted. Their saved drafts (if any) are used as they are.</p>}
          {commentCount > 0 && !aiScoring && <p>• {commentCount} comment(s) won&apos;t be scored: no ANTHROPIC_API_KEY is set on the server.</p>}
        </div>
      )}
      <section className={card}>
        <h2 className="font-semibold">Pre-flight check</h2>
        <p className="mt-1 text-sm text-slate-600">
          {baseInput.ras.length} RAs · {baseInput.nights.length} nights · {baseInput.nights.reduce((a, n) => a + n.required, 0)} shifts
        </p>
        {check.ok ? <p className="mt-2 text-green-800">✓ Feasible: ready to generate.</p> : check.problems.map((p) => <p key={p} className="mt-1 text-sm text-red-700">✗ {p}</p>)}
        {check.warnings.map((w) => <p key={w} className="mt-1 text-sm text-amber-800">⚠ {w}</p>)}
      </section>
      <section className={card}>
        <div className="grid gap-3 md:grid-cols-3">
          {numField('Time budget (seconds)', gen.timeBudgetMs / 1000, (n) => setGen({ ...gen, timeBudgetMs: Math.max(1, n) * 1000 }))}
          {numField('Max runs', gen.maxRuns, (n) => setGen({ ...gen, maxRuns: Math.max(1, Math.round(n)) }))}
          <label className="block text-sm">
            Seed (same seed + same input = same result)
            <div className="flex gap-2">
              <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))} className={inputCls} />
              <button type="button" className={`${btnSecondary} mt-1`} onClick={() => setSeed(Math.floor(Math.random() * 1_000_000))}>🎲</button>
            </div>
          </label>
        </div>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium">Advanced: score weights and search</summary>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {WEIGHT_LABELS.map(([k, l]) => numField(l, gen.weights[k], (n) => setGen({ ...gen, weights: { ...gen.weights, [k]: n } }), 0.05))}
            {numField('Shortlist share (0.05 = top 5%)', gen.shortlistPct, (n) => setGen({ ...gen, shortlistPct: n }), 0.01)}
            {numField('Shortlist minimum', gen.shortlistMin, (n) => setGen({ ...gen, shortlistMin: n }))}
            {numField('Pool size limit', gen.poolMax, (n) => setGen({ ...gen, poolMax: n }))}
            {numField('Min. share of nights that must differ', gen.diversityMinFraction, (n) => setGen({ ...gen, diversityMinFraction: n }), 0.01)}
            {numField('Moves without improvement before stopping', gen.localSearch.maxNoImprove, (n) => setGen({ ...gen, localSearch: { ...gen.localSearch, maxNoImprove: n } }))}
            {numField('Backtracking depth', gen.construction.backtrackLimit, (n) => setGen({ ...gen, construction: { ...gen.construction, backtrackLimit: n } }))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                setGen({ ...gen, weights: { ...gen.weights, ...MAXIMIZE_PICKS } });
                setMessage('Preset applied: top picks ×20, backups ×6, neutral −4, fairness −1, no spacing or clumping penalties. Fairness is now weak, so a few RAs may get noticeably fewer top picks than others. Not saved until you press “Save as term defaults”.');
              }}
            >
              Preset: maximize top picks &amp; backups
            </button>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                setGen({ ...gen, weights: { ...gen.weights, ...generator.weights } });
                setMessage('Weights reset to this term’s saved defaults.');
              }}
            >
              Reset weights to saved defaults
            </button>
          </div>
          <button
            type="button"
            className={`${btnSecondary} mt-3`}
            onClick={async () => {
              const r = await saveGeneratorSettingsAction(termId, gen);
              setMessage('error' in r && r.error ? r.error : 'Saved as this term’s defaults.');
            }}
          >
            Save as term defaults
          </button>
        </details>
      </section>
      <section className={card}>
        {!running ? (
          <button type="button" className={`${btnPrimary} w-full md:w-auto`} disabled={!check.ok} onClick={run}>
            Generate schedules
          </button>
        ) : (
          <button type="button" className={`${btnSecondary} w-full md:w-auto`} onClick={cancel}>
            Cancel (keeps what was found)
          </button>
        )}
        {progress && (
          <div className="mt-4">
            <div className="h-3 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={Math.round(progress.fraction * 100)}>
              <div className="h-full bg-gold transition-all" style={{ width: `${Math.round(progress.fraction * 100)}%` }} />
            </div>
            <LiveStats progress={progress} />
          </div>
        )}
        {message && <p role="status" className="mt-3 text-sm">{message}</p>}
      </section>
    </div>
  );
}
