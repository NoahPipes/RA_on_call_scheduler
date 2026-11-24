import { z } from 'zod';

/** What the model returns for one schedule: one entry per comment. Plain code validates every number. */
export const LlmScoreSchema = z.object({
  scores: z.array(
    z.object({
      ra: z.string(),
      applicable: z.boolean(),
      satisfaction: z.number().int(),
      importance: z.number().int(),
      reason: z.string(),
    }),
  ),
});
export type LlmScoreOutput = z.infer<typeof LlmScoreSchema>;
