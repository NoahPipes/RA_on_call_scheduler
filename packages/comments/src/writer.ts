/**
 * Optional simulator mode (spec 10.2): ask the LLM to rewrite templated
 * comments in varied, natural wording. That exercises the parser on text it
 * hasn't seen in a template. SERVER/CLI-ONLY.
 */
import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_PARSER_MODEL } from './llm.js';

export type CommentWriter = { rewrite(comment: string, authorName: string): Promise<string> };

const WRITER_PROMPT = `Rewrite a resident assistant's on-call scheduling comment the way a real college student might type it into a form: casual, varied wording, maybe a reason or a typo, 1–3 sentences, under 300 characters. Keep exactly the same wishes, people, dates and strength (how strongly they feel). Do not add new wishes. Reply with only the rewritten comment.`;

export function createLlmCommentWriter(opts: { client?: Anthropic; model?: string } = {}): CommentWriter {
  const client = opts.client ?? new Anthropic();
  const model = opts.model ?? DEFAULT_PARSER_MODEL;
  return {
    async rewrite(comment, authorName) {
      const response = await client.beta.messages.create({
        model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system: WRITER_PROMPT,
        messages: [{ role: 'user', content: `Author: ${authorName}\nComment: ${comment}` }],
      });
      if (response.stop_reason === 'refusal') return comment;
      const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').trim();
      return text || comment;
    },
  };
}
