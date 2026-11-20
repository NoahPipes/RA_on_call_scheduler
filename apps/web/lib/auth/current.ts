import 'server-only';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export type CurrentUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'admin' | 'ra';
};

/**
 * The signed-in, *active* roster member, or a redirect to sign-in. A person
 * the admin deactivated is signed out on their very next page load.
 */
export async function requireUser(): Promise<CurrentUser> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (!sub) redirect('/login');
  // RLS only lets an *active* user read their own row.
  const { data: row } = await supabase.from('users').select('id, email, first_name, last_name, role').eq('id', sub).maybeSingle();
  if (!row) redirect('/auth/signout?reason=removed');
  return { id: row.id, email: row.email, firstName: row.first_name, lastName: row.last_name, role: row.role };
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== 'admin') redirect('/');
  return user;
}
