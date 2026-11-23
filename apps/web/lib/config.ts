/**
 * App-wide (not per-term) login settings from spec section 2. Code length and
 * expiry must match the Supabase Auth settings (docs/SETUP.md).
 */
export const AUTH_CONFIG = {
  codeLength: 6,
  codeValidMinutes: 10,
  maxCodeRequestsPerHour: 5,
  maxWrongGuessesPerCode: 5,
  sessionMaxDays: 30,
  /** Admin-issued sign-in codes (no email involved). */
  accessCodeValidDays: 7,
  accessCodeLength: 10,
  accessCodeMaxWrongGuesses: 5,
} as const;

export const GENERIC_CODE_MESSAGE = "If you're on the roster, a code is on its way. Check your junk folder too.";
