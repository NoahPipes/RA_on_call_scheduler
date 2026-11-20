import Link from 'next/link';
import { card } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { createClient } from '@/lib/supabase/server';
import { CreateTermForm } from './CreateTermForm';

const STATUS: Record<string, string> = {
  draft: 'Draft (RAs can’t see it)',
  collecting: 'Collecting preferences',
  generating: 'Generating (locked)',
  published: 'Published',
};

export default async function TermsPage() {
  await requireAdmin();
  const db = await createClient();
  const { data: terms } = await db.from('terms').select('id, name, start_date, end_date, status, is_sandbox').order('start_date', { ascending: false });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Terms</h1>
      <ul className="space-y-3">
        {(terms ?? []).map((t) => (
          <li key={t.id}>
            <Link href={`/admin/terms/${t.id}/settings`} className={`${card} block hover:ring-2 hover:ring-brand`}>
              <p className="font-semibold">
                {t.name} {t.is_sandbox && <span className="ml-2 rounded bg-purple-100 px-2 py-0.5 text-xs text-purple-800">Sandbox</span>}
              </p>
              <p className="text-sm text-slate-600">
                {t.start_date} → {t.end_date} · {STATUS[t.status]}
              </p>
            </Link>
          </li>
        ))}
        {(terms ?? []).length === 0 && <p className="text-slate-600">No terms yet.</p>}
      </ul>
      <CreateTermForm />
    </div>
  );
}
