import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth/current';
import { createClient } from '@/lib/supabase/server';
import { loadTerm } from '@/lib/term/load';
import { TermTabs } from './TermTabs';

export default async function TermLayout({ children, params }: { children: React.ReactNode; params: Promise<{ termId: string }> }) {
  await requireAdmin();
  const { termId } = await params;
  const term = await loadTerm(await createClient(), termId);
  if (!term) notFound();
  return (
    <div>
      <Link href="/admin/terms" className="text-sm text-slate-500 hover:underline">
        ← Terms
      </Link>
      <h1 className="mt-1 text-2xl font-semibold">
        {term.name}
        {term.is_sandbox && <span className="ml-2 rounded bg-purple-100 px-2 py-0.5 align-middle text-xs text-purple-800">Sandbox</span>}
      </h1>
      <p className="text-sm text-slate-600">
        {term.start_date} → {term.end_date} · status: {term.status}
      </p>
      <TermTabs termId={termId} />
      <div className="mt-6">{children}</div>
    </div>
  );
}
