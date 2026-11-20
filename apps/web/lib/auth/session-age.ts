/**
 * Sessions last 30 days on a device (spec section 2). Supabase refresh tokens
 * don't expire on the free plan, so we check when the person actually entered
 * their code: the `amr` claim in the access token records that time.
 */
export type ClaimsLike = { amr?: unknown; iat?: number };

/** Seconds-since-epoch of the most recent real sign-in, or null if unknown. */
export function signedInAt(claims: ClaimsLike): number | null {
  if (!Array.isArray(claims.amr)) return null;
  const times = claims.amr
    .map((e) => (e && typeof e === 'object' && 'timestamp' in e ? Number((e as { timestamp: unknown }).timestamp) : NaN))
    .filter((t) => Number.isFinite(t));
  return times.length ? Math.max(...times) : null;
}

export function isSessionTooOld(claims: ClaimsLike, nowMs: number, maxDays: number): boolean {
  const t = signedInAt(claims);
  if (t === null) return false;
  return nowMs - t * 1000 > maxDays * 86_400_000;
}
