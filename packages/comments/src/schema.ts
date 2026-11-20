import { RULE_TYPES } from '@ra/engine';
import { z } from 'zod';

/**
 * What the LLM returns. Deliberately flat (every field present, unused ones
 * null/empty) and name-based, so the model never has to know internal ids.
 */
export const LlmRuleSchema = z.object({
  type: z.enum(RULE_TYPES),
  strength: z.enum(['weak', 'medium', 'strong']),
  weekdays: z.array(z.enum(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'])),
  period: z.enum(['early', 'middle', 'late', 'dates', 'none']),
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
  other_ra: z.string().nullable(),
  nights: z.number().int().nullable(),
  note: z.string().nullable(),
  quote: z.string(),
});
export type LlmRule = z.infer<typeof LlmRuleSchema>;

export const LlmOutputSchema = z.object({ rules: z.array(LlmRuleSchema) });
export type LlmOutput = z.infer<typeof LlmOutputSchema>;
