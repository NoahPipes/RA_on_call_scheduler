import 'server-only';

/** Secret that keys the access-code hash. Server-only; falls back to the Supabase secret key. */
export function accessPepper(): string {
  const p = process.env.ACCESS_CODE_PEPPER || process.env.SUPABASE_SECRET_KEY;
  if (!p) throw new Error('Missing SUPABASE_SECRET_KEY (server environment only).');
  return p;
}
