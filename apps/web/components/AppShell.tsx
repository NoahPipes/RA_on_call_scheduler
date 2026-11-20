import Link from 'next/link';
import type { CurrentUser } from '@/lib/auth/current';

/** Header + content area shared by signed-in pages. */
export function AppShell({ user, children }: { user: CurrentUser; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 bg-brand text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="font-semibold">
            RA On-Call
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            {user.role === 'admin' && (
              <>
                <Link href="/admin/terms" className="rounded-lg px-3 py-2 hover:bg-white/10">
                  Terms
                </Link>
                <Link href="/admin/roster" className="rounded-lg px-3 py-2 hover:bg-white/10">
                  Roster
                </Link>
                <Link href="/admin/simulator" className="hidden rounded-lg px-3 py-2 hover:bg-white/10 sm:inline">
                  Simulator
                </Link>
              </>
            )}
            <form action="/auth/signout" method="post">
              <button className="rounded-lg px-3 py-2 hover:bg-white/10">Sign out</button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  );
}
