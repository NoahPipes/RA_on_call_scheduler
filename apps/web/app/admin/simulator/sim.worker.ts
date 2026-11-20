/// <reference lib="webworker" />
import { ScheduleGenerator } from '@ra/engine';
import { buildReport, formatReport, simulate, type SimOptions } from '@ra/sim';

self.onmessage = (e: MessageEvent<{ type: 'start'; opts: SimOptions } | { type: 'cancel' }>) => {
  if (e.data.type !== 'start') return;
  try {
    const sim = simulate(e.data.opts);
    const g = new ScheduleGenerator(sim.input);
    const tick = () => {
      const more = g.step(150);
      self.postMessage({ type: 'progress', fraction: g.progress.fraction, runs: g.progress.runs });
      if (more) setTimeout(tick, 0);
      else self.postMessage({ type: 'done', text: formatReport(buildReport(sim, g.result()), { details: true }) });
    };
    tick();
  } catch (err) {
    self.postMessage({ type: 'done', text: `Error: ${err instanceof Error ? err.message : String(err)}` });
  }
};
