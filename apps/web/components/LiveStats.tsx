'use client';

import type { Progress } from '@ra/engine';

const fmt = (n: number) => n.toFixed(0);
const pct = (n: number) => `${Math.round(n * 100)}%`;

function Tile({ title, big, small }: { title: string; big: React.ReactNode; small?: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-black/5">
      <p className="text-xs text-slate-500">{title}</p>
      <p className="text-xl font-bold leading-tight">{big}</p>
      {small && <p className="mt-0.5 text-xs text-slate-600">{small}</p>}
    </div>
  );
}

/** Best base score over time as a small step chart. */
function Sparkline({ history }: { history: { runs: number; best: number }[] }) {
  if (history.length < 2) return null;
  const W = 300;
  const H = 56;
  const maxRuns = history[history.length - 1]!.runs;
  const lo = history[0]!.best;
  const hi = history[history.length - 1]!.best;
  const span = Math.max(1, hi - lo);
  const x = (r: number) => (r / Math.max(1, maxRuns)) * (W - 4) + 2;
  const y = (b: number) => H - 4 - ((b - lo) / span) * (H - 8);
  let d = `M ${x(history[0]!.runs)} ${y(history[0]!.best)}`;
  for (let i = 1; i < history.length; i++) d += ` H ${x(history[i]!.runs)} V ${y(history[i]!.best)}`;
  d += ` H ${W - 2}`;
  return (
    <div>
      <p className="text-xs text-slate-500">Best base score over time ({fmt(lo)} → {fmt(hi)})</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-14 w-full" role="img" aria-label={`Best score rose from ${fmt(lo)} to ${fmt(hi)} over ${maxRuns} runs`}>
        <path d={d} fill="none" stroke="#e3a00c" strokeWidth="2.5" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/**
 * Live statistics about the schedules found so far. Every number comes from the
 * engine's real scorers (not the search's running totals), so the best score here
 * is the one the Results page will rank first.
 */
export function LiveStats({ progress }: { progress: Progress }) {
  const live = progress.live;
  if (!live) {
    return <p className="mt-3 text-sm text-slate-600">{progress.runs} runs so far; no valid schedule yet…</p>;
  }
  const secs = progress.elapsedMs / 1000;
  return (
    <div className="mt-4 space-y-3" aria-live="polite">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Tile
          title="Best score so far"
          big={fmt(live.bestTotal)}
          small={live.rulesTotal > 0 ? `base ${fmt(live.bestBase)} + comments ${fmt(live.bestComment)}` : `base score; comments are scored after the run`}
        />
        <Tile
          title="Schedules found"
          big={`${progress.validRuns} valid`}
          small={`${progress.accepted} kept as distinct · ${progress.rejected} too similar${progress.failedRuns ? ` · ${progress.failedRuns} runs failed` : ''}`}
        />
        <Tile title="Top picks in the best" big={pct(live.topPct)} small={`${live.topsGranted} of ${live.shifts} shifts · fewest for any RA: ${live.minTops}`} />
        <Tile title="Backups / neutral" big={`${live.backups} / ${live.neutrals}`} small={live.rulesTotal > 0 ? `comment rules met: ${live.rulesMet} of ${live.rulesTotal}` : 'comments are scored after the run'} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Sparkline history={live.history} />
        <div className="text-xs text-slate-600">
          <p>
            <b>Spread of kept schedules</b> (base score): worst {fmt(live.poolMin)} · median {fmt(live.poolMedian)} · best {fmt(live.poolMax)}
          </p>
          <p className="mt-1">
            {progress.runs} runs in {secs.toFixed(0)} s ({secs > 0 ? (progress.runs / secs).toFixed(1) : '–'} per second). {live.rulesTotal > 0
              ? `The best score is taken from the top ${live.shortlistSize} schedules by base score, re-ranked with comment points, which is the order the Results page uses.`
              : `The top ${live.shortlistSize} schedules by base score are kept; the AI then scores each one's comments and the Results page ranks them by base + comment points.`}
            {live.bestBaseInPool > live.bestBase + 0.5 && ` A different schedule has the higher base score (${fmt(live.bestBaseInPool)}) but fewer comment points.`}
          </p>
        </div>
      </div>
    </div>
  );
}
