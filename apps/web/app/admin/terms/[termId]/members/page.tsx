import { LocalTime } from '@/components/LocalTime';
import { card } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';
import { loadMembers } from '@/lib/term/load';
import { setMembershipAction } from '../../actions';
import { PilotPanel } from './PilotPanel';

export default async function MembersPage({ params }: { params: Promise<{ termId: string }> }) {
  const { termId } = await params;
  const db = await createClient();
  const members = await loadMembers(db, termId);
  const { data: everyone } = await db.from('users').select('id, first_name, last_name, active, role').eq('active', true).eq('is_fake', false).order('first_name');
  const ids = new Set(members.map((m) => m.id));
  const others = (everyone ?? []).filter((u) => !ids.has(u.id));
  const btn = 'min-h-11 rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50';
  const Op = ({ userId, op, children }: { userId: string; op: string; children: React.ReactNode }) => (
    <form action={setMembershipAction}>
      <input type="hidden" name="termId" value={termId} />
      <input type="hidden" name="userId" value={userId} />
      <button name="op" value={op} className={btn}>
        {children}
      </button>
    </form>
  );
  return (
    <div className="space-y-6">
      <PilotPanel termId={termId} real={members.filter((m) => !m.isFake && m.active && m.participating).length} fake={members.filter((m) => m.isFake).length} />
      <section className={card}>
        <h2 className="font-semibold">In this term ({members.filter((m) => m.participating && m.active).length} scheduled)</h2>
        <ul className="mt-3 divide-y divide-slate-200">
          {members.map((m) => (
            <li key={m.id} className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-medium">
                  {m.firstName} {m.lastName}
                  {!m.participating && <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs">Sitting out</span>}
                  {!m.active && <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs">Inactive on roster</span>}
                  {m.isFake && <span className="ml-2 rounded bg-purple-100 px-2 py-0.5 text-xs text-purple-800">Fake</span>}
                </p>
                <p className="text-sm text-slate-600">{m.submittedAt ? <>Submitted <LocalTime iso={m.submittedAt} /></> : 'Not submitted'}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Op userId={m.id} op={m.participating ? 'sit-out' : 'participate'}>
                  {m.participating ? 'Leave off this term' : 'Include'}
                </Op>
                {m.submittedAt && <Op userId={m.id} op="unsubmit">Reopen submission</Op>}
                <Op userId={m.id} op="remove">Remove</Op>
              </div>
            </li>
          ))}
        </ul>
      </section>
      {others.length > 0 && (
        <section className={card}>
          <h2 className="font-semibold">Not in this term</h2>
          <ul className="mt-3 divide-y divide-slate-200">
            {others.map((u) => (
              <li key={u.id} className="flex items-center justify-between py-3">
                <span>
                  {u.first_name} {u.last_name} {u.role === 'admin' && <span className="text-xs text-slate-500">(admin)</span>}
                </span>
                <Op userId={u.id} op="add">Add</Op>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
