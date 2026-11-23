import Image from 'next/image';
import Link from 'next/link';
import type { CurrentUser } from '@/lib/auth/current';
import { FeedbackLink } from './FeedbackLink';

const navLink = 'rounded-lg px-3 py-2 text-white/90 hover:bg-white/10 hover:text-gold';

/** Header + content area shared by signed-in pages. */
export function AppShell({ user, children }: { user: CurrentUser; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b-4 border-gold bg-black text-white" data-no-print>
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2">
          <Link href="/" className="flex items-center gap-2 font-semibold text-gold">
            <Image src="/mu-logo.png" alt="" width={28} height={33} priority />
            <span>RA On-Call</span>
          </Link>
          <nav className="flex items-center gap-0.5 text-sm">
            {user.role === 'admin' && (
              <>
                <Link href="/admin/terms" className={navLink}>
                  Terms
                </Link>
                <Link href="/admin/roster" className={navLink}>
                  Roster
                </Link>
                <Link href="/admin/simulator" className={`${navLink} hidden sm:inline`}>
                  Simulator
                </Link>
                <Link href="/admin/feedback" className={`${navLink} hidden sm:inline`}>
                  Feedback
                </Link>
              </>
            )}
            <form action="/auth/signout" method="post">
              <button className={navLink}>Sign out</button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
      <footer className="border-t border-black/10 py-4 text-center text-sm text-slate-600" data-no-print>
        <FeedbackLink /> <span className="mx-1 text-slate-400">·</span> RA On-Call Scheduler
      </footer>
    </div>
  );
}
