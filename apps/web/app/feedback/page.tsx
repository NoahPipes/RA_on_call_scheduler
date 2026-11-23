import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { card } from '@/components/ui';
import { requireUser } from '@/lib/auth/current';
import { FeedbackForm } from './FeedbackForm';

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const user = await requireUser();
  const { from } = await searchParams;
  const page = from && from.startsWith('/') ? from : '';
  const term = /\/terms\/([0-9a-f-]{36})/i.exec(page)?.[1] ?? '';
  return (
    <AppShell user={user}>
      <Link href={page || '/'} className="text-sm text-slate-500 hover:underline">← Back</Link>
      <h1 className="mt-1 text-2xl font-semibold">Send feedback</h1>
      <p className="mt-1 text-slate-600">We&apos;re testing this app. Anything you tell us helps: tell us what worked and what didn&apos;t.</p>
      <div className={`${card} mt-4 max-w-xl`}>
        <FeedbackForm page={page} termId={term} />
      </div>
    </AppShell>
  );
}
