import { requireAdmin } from '@/lib/auth/current';
import { createClient } from '@/lib/supabase/server';
import { AccessCodesPanel, CodeButton } from './AccessCodes';
import { AddForm } from './AddForm';
import { RowActions } from './RowActions';

export default async function RosterPage() {
  const me = await requireAdmin();
  const supabase = await createClient();
  const { data: users } = await supabase
    .from('users')
    .select('id, email, first_name, last_name, role, active')
    .eq('is_fake', false)
    .order('active', { ascending: false })
    .order('first_name');
  const list = users ?? [];
  const activeCount = list.filter((u) => u.active).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Roster</h1>
        <p className="mt-1 text-slate-600">
          {activeCount} active · {list.length - activeCount} inactive. Only active people on this list can sign in.
        </p>
      </div>
      <AddForm />
      <AccessCodesPanel />
      <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-sm">
        {list.map((u) => (
          <li key={u.id} className={`flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between ${u.active ? '' : 'bg-slate-50'}`}>
            <div className="min-w-0">
              <p className="font-medium">
                {u.first_name} {u.last_name}
                {u.role === 'admin' && <span className="ml-2 rounded bg-gold-soft px-2 py-0.5 text-xs font-medium text-black ring-1 ring-gold">Admin</span>}
                {!u.active && <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs text-slate-700">Inactive</span>}
                {u.id === me.id && <span className="ml-2 text-xs text-slate-500">(you)</span>}
              </p>
              <p className="truncate text-sm text-slate-600">{u.email}</p>
            </div>
            <div className="flex flex-col gap-2 md:items-end">
            {u.active && <CodeButton userId={u.id} name={`${u.first_name} ${u.last_name}`.trim()} />}
            <RowActions
              userId={u.id}
              name={`${u.first_name} ${u.last_name}`.trim()}
              active={u.active}
              role={u.role}
              isSelf={u.id === me.id}
            />
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-slate-500">
        Invite and reminder emails come in a later build phase. For now, tell people to sign in with their email.
      </p>
    </div>
  );
}
