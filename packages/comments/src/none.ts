import type { CommentParser } from './types.js';

/**
 * No-AI fallback (spec 6.2): the Comments page opens with empty rules and the
 * admin builds them with dropdowns.
 */
export const noneParser: CommentParser = {
  name: 'none',
  async parse() {
    return { rules: [], issues: [], source: 'none' };
  },
};
