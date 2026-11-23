import { LocalTime } from '@/components/LocalTime';
import { card } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { createClient } from '@/lib/supabase/server';
import { deleteFeedbackAction } from './actions';

export default async function AdminFeedbackPage() {
  await requireAdmin();
  const db = await createClient();
  const { data } = await db
    .from('feedback')
    .select('id, message, page, created_at, users!inner(first_name, last_name)')
    .order('created_at', { ascending: false })
    .limit(200);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Feedback</h1>
      {(data ?? []).length === 0 && <p className="text-slate-600">Nothing yet. RAs reach the form from the &quot;Send feedback&quot; link at the bottom of every page.</p>}
      <ul className="space-y-3">
        {(data ?? []).map((f) => (
          <li key={f.id} className={card}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-slate-600">
              <span className="font-medium text-slate-900">{f.users.first_name} {f.users.last_name}</span>
              <span>
                <LocalTime iso={f.created_at} />
                {f.page && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs">{f.page}</span>}
              </span>
            </div>
            <p className="mt-2 whitespace-pre-wrap">{f.message}</p>
            <form action={deleteFeedbackAction} className="mt-2">
              <input type="hidden" name="id" value={f.id} />
              <button className="min-h-9 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-50">Delete</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
