import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The engine must stay free of web, DOM, database and Node runtime code so it
 * runs unchanged in a Web Worker and the CLI. (tsconfig.src.json also compiles
 * src/ with no DOM and no Node types.)
 */
const SRC = join(__dirname, '..', 'src');
const FORBIDDEN = [
  /from ['"](node:|fs|path|os|child_process|http)/,
  /from ['"](react|next|@supabase|pg|@anthropic-ai)/,
  /\b(window|document|localStorage|fetch|process)\b\s*[.(]/,
];

describe('engine purity', () => {
  for (const file of readdirSync(SRC).filter((f) => f.endsWith('.ts'))) {
    it(`${file} has no web/database/runtime dependencies`, () => {
      // Ignore comments so prose like "a 7-day window." doesn't trip the check.
      const text = readFileSync(join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      for (const re of FORBIDDEN) expect(text).not.toMatch(re);
    });
  }
  it('package.json has no runtime dependencies', () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
    expect(pkg.dependencies ?? {}).toEqual({});
  });
});
