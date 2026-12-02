/**
 * LLM comment scorer. SERVER-ONLY: it needs the Anthropic API key.
 *
 * The model reads one schedule (0/1 strings per RA plus calendar facts) and every RA's comment, and
 * says how well the schedule honours each comment (0–100) and how much the RA cares (1–3). Plain code
 * validates those numbers and turns them into points on the same scale as the base score:
 *   points = satisfaction (0..1) × importance × commentMultiplier
 * The search itself never calls the model: it is used once per shortlisted schedule, after generation.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { SCORER_SYSTEM_PROMPT, scorerUserMessage } from './prompt';
import { renderSchedule, type ScoreRequest } from './render';
import { LlmScoreSchema } from './schema';

export const DEFAULT_SCORER_MODEL = 'claude-haiku-5-5';

export type ScoreWeights = { commentMultiplier: number; ruleMetAt: number; ruleMissedBelow: number };
export type CommentStatus = 'met' | 'partial' | 'missed' | 'not_applicable';

export type CommentScoreItem = {
  raId: string;
  /** False when the comment holds no schedule wish to judge. */
  applicable: boolean;
  /** 0..1 */
  satisfaction: number;
  importance: 1 | 2 | 3;
  points: number;
  status: CommentStatus;
  reason: string;
};

export type ScheduleScoring =
  | {
      ok: true;
      items: CommentScoreItem[];
      commentScore: number;
      met: number;
      partial: number;
      missed: number;
      model: string;
      /** Anything worth showing the admin (e.g. a comment the model skipped twice). */
      notes: string[];
    }
  | { ok: false; error: string };

export interface CommentScorer {
  readonly model: string;
  score(req: ScoreRequest, weights: ScoreWeights): Promise<ScheduleScoring>;
}

export type LlmScorerOptions = {
  /** Defaults to `new Anthropic()`, which reads ANTHROPIC_API_KEY from the server environment. */
  client?: Anthropic;
  model?: string;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Tries per schedule when the answer is unreadable or skips a comment. */
  attempts?: number;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Swap the model's internal RA codes ("RA07's shifts") for real names, so reasons read naturally. */
export function nameCodes(text: string, codeToName: Map<string, string>): string {
  return text.replace(/\bRA(\d{2})\b/g, (code) => codeToName.get(code) ?? code);
}

/** Turn the model's raw entries into validated items; reports which commenting RAs were not covered. */
export function toItems(
  raw: { ra: string; applicable: boolean; satisfaction: number; importance: number; reason: string }[],
  codeToId: Map<string, string>,
  expected: string[],
  w: ScoreWeights,
  codeToName: Map<string, string> = new Map(),
): { items: CommentScoreItem[]; missing: string[] } {
  const seen = new Set<string>();
  const items: CommentScoreItem[] = [];
  for (const r of raw) {
    const raId = codeToId.get(r.ra.trim().toUpperCase());
    if (!raId || seen.has(raId) || !expected.includes(raId)) continue;
    seen.add(raId);
    const applicable = r.applicable !== false;
    const satisfaction = applicable ? clamp(Math.round(r.satisfaction), 0, 100) / 100 : 0;
    const importance = clamp(Math.round(r.importance), 1, 3) as 1 | 2 | 3;
    const points = applicable ? satisfaction * importance * w.commentMultiplier : 0;
    const status: CommentStatus = !applicable ? 'not_applicable' : satisfaction >= w.ruleMetAt ? 'met' : satisfaction < w.ruleMissedBelow ? 'missed' : 'partial';
    items.push({ raId, applicable, satisfaction, importance, points, status, reason: nameCodes(r.reason.trim(), codeToName).slice(0, 400) });
  }
  return { items, missing: expected.filter((id) => !seen.has(id)) };
}

export function summarizeItems(items: CommentScoreItem[]) {
  return {
    commentScore: items.reduce((a, i) => a + i.points, 0),
    met: items.filter((i) => i.status === 'met').length,
    partial: items.filter((i) => i.status === 'partial').length,
    missed: items.filter((i) => i.status === 'missed').length,
  };
}

export function createLlmScorer(opts: LlmScorerOptions = {}): CommentScorer {
  const client = opts.client ?? new Anthropic();
  const model = opts.model ?? DEFAULT_SCORER_MODEL;
  const effort = opts.effort ?? 'medium';
  const attempts = Math.max(1, opts.attempts ?? 2);

  return {
    model,
    async score(req, weights): Promise<ScheduleScoring> {
      const expected = [...new Set(req.comments.filter((c) => c.text.trim()).map((c) => c.raId))];
      if (expected.length === 0) {
        return { ok: true, items: [], commentScore: 0, met: 0, partial: 0, missed: 0, model, notes: [] };
      }
      const rendered = renderSchedule(req);
      const nameById = new Map(req.ras.map((r) => [r.id, r.name]));
      const codeToName = new Map([...rendered.codeToId].map(([code, id]) => [code, nameById.get(id) ?? code]));
      let lastProblem = 'no answer';
      for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
          const response = await client.beta.messages.parse({
            model,
            max_tokens: 8000,
            output_config: { effort, format: betaZodOutputFormat(LlmScoreSchema) },
            system: SCORER_SYSTEM_PROMPT,
            messages: [{ role: 'user', content: scorerUserMessage(rendered.text) }],
          });
          if (response.stop_reason === 'refusal') return { ok: false, error: 'The AI declined to score this schedule.' };
          if (!response.parsed_output) {
            lastProblem = 'the answer could not be read';
            continue;
          }
          const { items, missing } = toItems(response.parsed_output.scores, rendered.codeToId, expected, weights, codeToName);
          if (missing.length && attempt < attempts) {
            lastProblem = `${missing.length} comment(s) were skipped`;
            continue;
          }
          const notes = missing.length ? [`${missing.length} comment(s) were not scored by the AI and count as 0 points.`] : [];
          return { ok: true, items, ...summarizeItems(items), model, notes };
        } catch (err) {
          lastProblem = describeError(err);
          if (err instanceof Anthropic.AuthenticationError) break;
        }
      }
      return { ok: false, error: `AI scoring failed (${lastProblem}).` };
    },
  };
}

/** Scores many schedules a few at a time. Result order matches the input order. */
export async function scoreMany(scorer: CommentScorer, reqs: ScoreRequest[], weights: ScoreWeights, concurrency = 4): Promise<ScheduleScoring[]> {
  const out = new Array<ScheduleScoring>(reqs.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < reqs.length; i = next++) out[i] = await scorer.score(reqs[i]!, weights);
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), reqs.length) }, worker));
  return out;
}

/** The LLM scorer when ANTHROPIC_API_KEY is set; otherwise null (comments are then not scored). COMMENT_SCORER_MODEL overrides the model. */
export function createScorerFromEnv(env: Record<string, string | undefined> = process.env): CommentScorer | null {
  if (!env.ANTHROPIC_API_KEY) return null;
  return createLlmScorer({ model: env.COMMENT_SCORER_MODEL || DEFAULT_SCORER_MODEL });
}

function describeError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return 'the API key was rejected';
  if (err instanceof Anthropic.RateLimitError) return 'rate limited, try again in a minute';
  if (err instanceof Anthropic.APIConnectionError) return 'could not reach the API';
  if (err instanceof Anthropic.APIError) return `API error ${err.status}`;
  return err instanceof Error ? err.message : 'unknown error';
}
