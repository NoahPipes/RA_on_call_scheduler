import type { ISODate, RaId, Rule } from '@ra/engine';

export type RosterEntry = { id: RaId; firstName: string; lastName?: string };

export type ParseRequest = {
  comment: string;
  /** The RA who wrote the comment. */
  authorId: RaId;
  roster: RosterEntry[];
  termStart: ISODate;
  termEnd: ISODate;
};

export type ParseResult = {
  /** Validated rules, ready for the admin to review (never auto-approved). */
  rules: Rule[];
  /** Problems found while validating (e.g. "named someone not on the roster"); shown to the admin. */
  issues: string[];
  source: 'llm' | 'none';
};

export interface CommentParser {
  readonly name: 'llm' | 'none';
  parse(req: ParseRequest): Promise<ParseResult>;
}
