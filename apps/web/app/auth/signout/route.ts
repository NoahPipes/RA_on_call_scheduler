import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

async function signOut(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const reason = request.nextUrl.searchParams.get('reason') === 'removed' ? 'removed' : 'signedout';
  return NextResponse.redirect(new URL(`/login?reason=${reason}`, request.url), { status: 303 });
}

export const GET = signOut;
export const POST = signOut;
