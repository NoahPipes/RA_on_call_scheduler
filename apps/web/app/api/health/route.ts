import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Tiny database touch for the weekly keep-alive ping (free Supabase projects
 * pause after a period of inactivity). Returns no data.
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  const { error } = await createAdminClient().from('terms').select('id', { head: true, count: 'exact' });
  return NextResponse.json({ ok: !error }, { status: error ? 503 : 200 });
}
