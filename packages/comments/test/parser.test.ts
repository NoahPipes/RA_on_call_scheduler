import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import {
  convertRules,
  createLlmParser,
  createParserFromEnv,
  matchRosterName,
  noneParser,
  PARSER_SYSTEM_PROMPT,
  type LlmRule,
  type ParseRequest,
} from '../src/index';

const roster = [
  { id: 'u1', firstName: 'Noah', lastName: 'Pipes' },
  { id: 'u2', firstName: 'Aaron', lastName: 'Adams' },
  { id: 'u3', firstName: 'Maya', lastName: 'Brooks' },
  { id: 'u4', firstName: 'Jordan', lastName: 'Chen' },
  { id: 'u5', firstName: 'Jordan', lastName: 'Diaz' },
];
const req = (comment: string): ParseRequest => ({
  comment,
  authorId: 'u1',
  roster,
  termStart: '2026-08-24',
  termEnd: '2026-12-13',
});
const blank: Omit<LlmRule, 'type'> = {
  strength: 'medium', weekdays: [], period: 'none', start_date: null, end_date: null,
  other_ra: null, nights: null, note: null, quote: '',
};
const rule = (r: Partial<LlmRule> & Pick<LlmRule, 'type'>): LlmRule => ({ ...blank, ...r });

/** A stand-in for the Anthropic client that records the request and returns a canned reply. */
function fakeClient(reply: unknown | Error) {
  const parse = vi.fn(async (_params: unknown) => {
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return { client: { beta: { messages: { parse } } } as unknown as Anthropic, parse };
}

describe('none parser', () => {
  it('returns no rules (admin builds them by hand)', async () => {
    expect(await noneParser.parse(req('I prefer Wednesdays'))).toEqual({ rules: [], issues: [], source: 'none' });
  });
});

describe('createParserFromEnv', () => {
  it('uses the no-AI parser without a key, the LLM parser with one', () => {
    expect(createParserFromEnv({}).name).toBe('none');
    expect(createParserFromEnv({ ANTHROPIC_API_KEY: 'sk-test' }).name).toBe('llm');
  });
});

describe('LLM parser', () => {
  it('sends a fixed prompt, the roster names and the term, and converts the JSON', async () => {
    const { client, parse } = fakeClient({
      stop_reason: 'end_turn',
      parsed_output: {
        rules: [
          rule({ type: 'prefer_weekday', weekdays: ['Wednesday'], strength: 'medium', quote: 'I prefer Wednesdays' }),
          rule({ type: 'after_ra', other_ra: 'Aaron', nights: 1, strength: 'strong', quote: "right after Aaron's" }),
          rule({ type: 'avoid_period', start_date: '2026-10-12', end_date: '2026-10-18', strength: 'weak', quote: 'avoid the week of Oct 12 if possible' }),
          rule({ type: 'prefer_period', period: 'early', quote: 'earlier is better' }),
        ],
      },
    });
    const out = await createLlmParser({ client }).parse(
      req("I prefer Wednesdays, I really need to be right after Aaron's, avoid the week of Oct 12 if possible. Earlier is better."),
    );
    expect(out.issues).toEqual([]);
    expect(out.rules).toEqual([
      { type: 'prefer_weekday', weekdays: [3], strength: 2 },
      { type: 'after_ra', otherRaId: 'u2', withinNights: 1, strength: 3 },
      { type: 'avoid_period', start: '2026-10-12', end: '2026-10-18', strength: 1 },
      { type: 'prefer_period', period: 'early', strength: 2 },
    ]);

    const params = parse.mock.calls[0]![0] as Record<string, any>;
    expect(params.model).toBe('claude-haiku-5-5');
    expect(params.system).toBe(PARSER_SYSTEM_PROMPT);
    // Haiku has no server-side refusal fallback, so none is requested.
    expect(params.betas).toBeUndefined();
    expect(params.fallbacks).toBeUndefined();
    expect(params.output_config.effort).toBe('low');
    expect(params.output_config.format).toBeDefined();
    const user = params.messages[0].content as string;
    expect(user).toContain('Term: 2026-08-24 to 2026-12-13');
    expect(user).toContain('Aaron Adams');
    expect(user).not.toContain('Noah Pipes'); // the author isn't offered as "another RA"
    expect(user).toMatch(/<comment>\nI prefer Wednesdays.*\n<\/comment>/);
  });

  it('turns invalid suggestions into notes and explains why', async () => {
    const { client } = fakeClient({
      stop_reason: 'end_turn',
      parsed_output: {
        rules: [
          rule({ type: 'after_ra', other_ra: 'Zelda', quote: "after Zelda's" }),
          rule({ type: 'apart_from_ra', other_ra: 'Jordan', quote: 'not next to Jordan' }),
          rule({ type: 'avoid_period', start_date: '2027-03-01', end_date: '2027-03-07', quote: 'spring break' }),
          rule({ type: 'note_only', note: 'Has a car for supply runs', quote: 'I have a car' }),
        ],
      },
    });
    const out = await createLlmParser({ client }).parse(req('...'));
    expect(out.rules).toEqual([
      { type: 'note_only', text: "after Zelda's" },
      { type: 'note_only', text: 'not next to Jordan' },
      { type: 'note_only', text: 'spring break' },
      { type: 'note_only', text: 'Has a car for supply runs' },
    ]);
    expect(out.issues[0]).toMatch(/Zelda.*not on the roster/);
    expect(out.issues[1]).toMatch(/Jordan.*more than one RA/);
    expect(out.issues[2]).toMatch(/date range/);
  });

  it('falls back to a note when the model declines', async () => {
    const { client } = fakeClient({ stop_reason: 'refusal', parsed_output: null });
    const out = await createLlmParser({ client }).parse(req('I prefer Mondays'));
    expect(out.rules).toEqual([{ type: 'note_only', text: 'I prefer Mondays' }]);
    expect(out.issues[0]).toMatch(/declined/);
  });

  it('never throws on API errors; the admin can still add rules by hand', async () => {
    const { client } = fakeClient(new Error('socket hang up'));
    const out = await createLlmParser({ client }).parse(req('I prefer Mondays'));
    expect(out.rules).toEqual([{ type: 'note_only', text: 'I prefer Mondays' }]);
    expect(out.issues[0]).toMatch(/AI parsing failed \(socket hang up\)/);
  });

  it('skips the call for an empty comment', async () => {
    const { client, parse } = fakeClient({});
    expect((await createLlmParser({ client }).parse(req('   '))).rules).toEqual([]);
    expect(parse).not.toHaveBeenCalled();
  });
});

describe('roster name matching', () => {
  it('matches first names, possessives, and last-name initials; excludes the author', () => {
    expect(matchRosterName("Aaron's", roster, 'u1')).toMatchObject({ id: 'u2' });
    expect(matchRosterName('maya', roster, 'u1')).toMatchObject({ id: 'u3' });
    expect(matchRosterName('Jordan', roster, 'u1')).toBe('ambiguous');
    expect(matchRosterName('Jordan D.', roster, 'u1')).toMatchObject({ id: 'u5' });
    expect(matchRosterName('Noah', roster, 'u1')).toBeNull();
  });
  it('applies default night counts', () => {
    const { rules } = convertRules(
      [rule({ type: 'before_ra', other_ra: 'Maya' }), rule({ type: 'apart_from_ra', other_ra: 'Aaron' })],
      req('x'),
    );
    expect(rules).toEqual([
      { type: 'before_ra', otherRaId: 'u3', withinNights: 1, strength: 2 },
      { type: 'apart_from_ra', otherRaId: 'u2', atLeastNights: 2, strength: 2 },
    ]);
  });
});
