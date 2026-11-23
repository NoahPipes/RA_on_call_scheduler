import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '@/lib/database.types';
import { AUTH_CONFIG } from '@/lib/config';
import { isSessionTooOld } from '@/lib/auth/session-age';
import { publicEnv } from '@/lib/env';

/** Paths anyone can open without signing in. */
const PUBLIC_PATHS = ['/login', '/auth/signout', '/api/health', '/access', '/_vercel'];

/**
 * Runs before every page: refreshes the Supabase session cookies, ends
 * sessions older than 30 days, and sends signed-out visitors to /login.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = publicEnv();
  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });

  // Verifies the JWT (don't trust getSession() on the server).
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

  const redirectTo = (target: string) => {
    const r = NextResponse.redirect(new URL(target, request.url));
    for (const c of response.cookies.getAll()) r.cookies.set(c);
    return r;
  };

  if (claims && isSessionTooOld(claims, Date.now(), AUTH_CONFIG.sessionMaxDays)) {
    await supabase.auth.signOut();
    return redirectTo('/login?reason=expired');
  }
  if (!claims && !isPublic) return redirectTo('/login');
  if (claims && path === '/login') return redirectTo('/');
  return response;
}
