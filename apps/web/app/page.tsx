import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { requireUser } from '@/lib/auth/current';

export default async function Home() {
  const user = await requireUser();
  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold">Hi, {user.firstName}</h1>
      <p className="mt-1 text-slate-600">
        Signed in as {user.email} · {user.role === 'admin' ? 'Admin' : 'RA'}
      </p>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="font-semibold">My preferences</h2>
          <p className="mt-1 text-sm text-slate-600">The preference calendar arrives in the next build phase.</p>
        </section>
        {user.role === 'admin' && (
          <Link href="/admin/roster" className="block rounded-2xl bg-white p-5 shadow-sm hover:ring-2 hover:ring-brand">
            <h2 className="font-semibold">Roster →</h2>
            <p className="mt-1 text-sm text-slate-600">Add RAs, deactivate or remove people, promote co-admins.</p>
          </Link>
        )}
      </div>
    </AppShell>
  );
}
