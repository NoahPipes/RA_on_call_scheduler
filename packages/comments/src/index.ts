/**
 * @ra/comments — SERVER-ONLY. Never import this from browser code: the LLM
 * parser reads the Anthropic API key from the server environment.
 */
if (typeof (globalThis as { window?: unknown }).window !== 'undefined') {
  throw new Error('@ra/comments is server-only and must not be bundled into browser code.');
}

import { createLlmParser, DEFAULT_PARSER_MODEL, type LlmParserOptions } from './llm';
import { noneParser } from './none';
import type { CommentParser } from './types';

export * from './types';
export { noneParser } from './none';
export { createLlmParser, DEFAULT_PARSER_MODEL, type LlmParserOptions } from './llm';
export { createLlmCommentWriter, type CommentWriter } from './writer';
export { convertRules, matchRosterName } from './convert';
export { LlmOutputSchema, LlmRuleSchema, type LlmRule, type LlmOutput } from './schema';
export { PARSER_SYSTEM_PROMPT } from './prompt';

/**
 * LLM parser when ANTHROPIC_API_KEY is set, otherwise the no-AI parser
 * (the admin builds rules by hand). COMMENT_PARSER_MODEL overrides the model.
 */
export function createParserFromEnv(env: Record<string, string | undefined> = process.env): CommentParser {
  if (!env.ANTHROPIC_API_KEY) return noneParser;
  const opts: LlmParserOptions = { model: env.COMMENT_PARSER_MODEL || DEFAULT_PARSER_MODEL };
  return createLlmParser(opts);
}
