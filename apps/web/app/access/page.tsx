import Image from 'next/image';
import { checkAccessCode } from '@/lib/auth/access-code';
import { accessPepper } from '@/lib/auth/pepper';
import { createAdminClient } from '@/lib/supabase/admin';
import { AccessButton } from './AccessButton';

/**
 * Landing page for an access link. It only *checks* the code (to show a friendly
 * name); signing in happens when the person taps the button.
 */
export default async function AccessPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams;
  const checked = c ? await checkAccessCode({ admin: createAdminClient(), auth: undefined as never, pepper: accessPepper() }, c) : null;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <Image src="/mu-logo.png" alt="" width={56} height={66} className="mb-4" priority />
      <h1 className="text-2xl font-semibold">RA On-Call Scheduler</h1>
      {checked?.ok ? (
        <>
          <p className="mb-6 mt-1 text-slate-600">Hi {checked.firstName}! Tap the button to sign in on this device.</p>
          <AccessButton code={c!} />
        </>
      ) : (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {c ? checked?.message : 'This link is missing its code.'} You can also{' '}
          <a href="/login" className="font-medium underline">
            sign in with your email
          </a>
          .
        </p>
      )}
    </main>
  );
}
