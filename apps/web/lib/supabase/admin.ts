import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { publicEnv } from '@/lib/env';

/**
 * Service-role client: bypasses Row Level Security. SERVER ONLY.
 * The `server-only` import makes the build fail if browser code imports this.
 */
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error('Missing SUPABASE_SECRET_KEY (server environment only).');
  if (process.env.NEXT_PUBLIC_SUPABASE_SECRET_KEY) {
    throw new Error('Remove NEXT_PUBLIC_SUPABASE_SECRET_KEY: the secret key must never be public.');
  }
  return createClient<Database>(publicEnv().url, secret, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
