/**
 * @ra/comments — SERVER-ONLY. Never import this from browser code: the LLM
 * parser reads the Anthropic API key from the server environment.
 */
if (typeof (globalThis as { window?: unknown }).window !== 'undefined') {
  throw new Error('@ra/comments is server-only and must not be bundled into browser code.');
}

import { createLlmParser, DEFAULT_PARSER_MODEL, type LlmParserOptions } from './llm.js';
import { noneParser } from './none.js';
import type { CommentParser } from './types.js';

export * from './types.js';
export { noneParser } from './none.js';
export { createLlmParser, DEFAULT_PARSER_MODEL, type LlmParserOptions } from './llm.js';
export { createLlmCommentWriter, type CommentWriter } from './writer.js';
export { convertRules, matchRosterName } from './convert.js';
export { LlmOutputSchema, LlmRuleSchema, type LlmRule, type LlmOutput } from './schema.js';
export { PARSER_SYSTEM_PROMPT } from './prompt.js';

/**
 * LLM parser when ANTHROPIC_API_KEY is set, otherwise the no-AI parser
 * (the admin builds rules by hand). COMMENT_PARSER_MODEL overrides the model.
 */
export function createParserFromEnv(env: Record<string, string | undefined> = process.env): CommentParser {
  if (!env.ANTHROPIC_API_KEY) return noneParser;
  const opts: LlmParserOptions = { model: env.COMMENT_PARSER_MODEL || DEFAULT_PARSER_MODEL };
  return createLlmParser(opts);
}
