/**
 * LLM comment parser (spec 6.2). SERVER-ONLY: it needs the Anthropic API key.
 *
 * One call per comment, structured JSON output checked against a Zod schema,
 * then converted and validated by plain code. The LLM never scores or ranks
 * schedules; it only suggests rules for the admin to approve.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { convertRules } from './convert.js';
import { PARSER_SYSTEM_PROMPT, parserUserMessage } from './prompt.js';
import { LlmOutputSchema } from './schema.js';
import type { CommentParser, ParseRequest, ParseResult } from './types.js';

export const DEFAULT_PARSER_MODEL = 'claude-opus-5-5';

export type LlmParserOptions = {
  /** Defaults to `new Anthropic()`, which reads ANTHROPIC_API_KEY from the server environment. */
  client?: Anthropic;
  model?: string;
  /** Extraction is a simple task; low effort keeps it fast and cheap. */
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
};

export function createLlmParser(opts: LlmParserOptions = {}): CommentParser {
  const client = opts.client ?? new Anthropic();
  const model = opts.model ?? DEFAULT_PARSER_MODEL;
  const effort = opts.effort ?? 'low';

  return {
    name: 'llm',
    async parse(req: ParseRequest): Promise<ParseResult> {
      const comment = req.comment.trim();
      if (!comment) return { rules: [], issues: [], source: 'llm' };
      const author = req.roster.find((r) => r.id === req.authorId);
      const rosterNames = req.roster
        .filter((r) => r.id !== req.authorId)
        .map((r) => (r.lastName ? `${r.firstName} ${r.lastName}` : r.firstName));

      try {
        const response = await client.beta.messages.parse({
          model,
          max_tokens: 16000,
          // If the model declines, the API retries on a fallback model in the same call.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort, format: betaZodOutputFormat(LlmOutputSchema) },
          system: PARSER_SYSTEM_PROMPT,
          messages: [
            {
              role: 'user',
              content: parserUserMessage({
                comment,
                authorName: author?.firstName ?? 'the RA',
                rosterNames,
                termStart: req.termStart,
                termEnd: req.termEnd,
              }),
            },
          ],
        });
        if (response.stop_reason === 'refusal') {
          return fallback(comment, 'The AI declined to parse this comment; add rules by hand.');
        }
        if (!response.parsed_output) {
          return fallback(comment, 'The AI response could not be read; add rules by hand.');
        }
        const { rules, issues } = convertRules(response.parsed_output.rules, req);
        return { rules, issues, source: 'llm' };
      } catch (err) {
        return fallback(comment, `AI parsing failed (${describeError(err)}); add rules by hand.`);
      }
    },
  };
}

function fallback(comment: string, issue: string): ParseResult {
  return { rules: [{ type: 'note_only', text: comment.slice(0, 500) }], issues: [issue], source: 'llm' };
}

function describeError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return 'the API key was rejected';
  if (err instanceof Anthropic.RateLimitError) return 'rate limited, try again in a minute';
  if (err instanceof Anthropic.APIConnectionError) return 'could not reach the API';
  if (err instanceof Anthropic.APIError) return `API error ${err.status}`;
  return err instanceof Error ? err.message : 'unknown error';
}
