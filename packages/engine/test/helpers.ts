import { buildNights, defaultTermSettings, withDefaults } from '../src/index.js';
import type { DeepPartial, EngineInput, EngineSettings, NightOverride, RaInput } from '../src/index.js';

/** Tiny hand-written inputs for unit tests. */
export function tinyInput(
  start: string,
  end: string,
  ras: Partial<RaInput>[],
  settings: DeepPartial<EngineSettings> = {},
  overrides: NightOverride[] = [],
): EngineInput {
  return {
    nights: buildNights(defaultTermSettings(start, end), overrides),
    ras: ras.map((r, i) => ({
      id: r.id ?? `r${i}`,
      name: r.name ?? `R${i}`,
      top: r.top ?? [],
      backup: r.backup ?? [],
      blackout: r.blackout ?? [],
      rules: r.rules ?? [],
    })),
    settings: withDefaults({ maxRuns: 50, timeBudgetMs: 10_000, ...settings }),
  };
}
