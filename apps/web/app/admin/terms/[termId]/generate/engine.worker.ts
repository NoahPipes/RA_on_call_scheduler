/// <reference lib="webworker" />
/**
 * Runs the scheduling engine off the main thread (spec 5.6): progress
 * messages every slice, and a cancel message stops it between slices.
 */
import { ScheduleGenerator, type EngineInput } from '@ra/engine';

let gen: ScheduleGenerator | null = null;

self.onmessage = (e: MessageEvent<{ type: 'start'; input: EngineInput } | { type: 'cancel' }>) => {
  const msg = e.data;
  if (msg.type === 'cancel') {
    gen?.cancel();
    return;
  }
  gen = new ScheduleGenerator(msg.input);
  if (!gen.feasibility.ok) {
    self.postMessage({ type: 'done', output: gen.result() });
    return;
  }
  const tick = () => {
    const more = gen!.step(150);
    self.postMessage({ type: 'progress', progress: gen!.progress });
    if (more) setTimeout(tick, 0); // yield so a cancel message can arrive
    else self.postMessage({ type: 'done', output: gen!.result() });
  };
  tick();
};
