'use client';

import { describeRule, type Rule } from '@ra/engine';
import { useState, useTransition } from 'react';
import { btnPrimary, btnSecondary, card } from '@/components/ui';
import { parseCommentsAction, saveCommentRulesAction } from '../run-actions';

type Item = { userId: string; name: string; text: string; rules: Rule[]; issues: string[]; approved: boolean; parsed: boolean };
type Person = { id: string; name: string };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TYPES: [Rule['type'], string][] = [
  ['prefer_weekday', 'Prefers weekday(s)'],
  ['avoid_weekday', 'Avoid weekday(s)'],
  ['prefer_period', 'Prefers part of term'],
  ['avoid_period', 'Avoid dates'],
  ['after_ra', 'Right after another RA'],
  ['before_ra', 'Right before another RA'],
  ['apart_from_ra', 'Apart from another RA'],
  ['spread_out', 'Spread shifts out'],
  ['bunch_up', 'Bunch shifts together'],
  ['note_only', 'Note only (not scored)'],
];
const sel = 'min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm';

function blank(type: Rule['type'], others: Person[], start: string): Rule {
  const s = 2 as const;
  switch (type) {
    case 'prefer_weekday':
    case 'avoid_weekday':
      return { type, weekdays: [3], strength: s };
    case 'prefer_period':
      return { type, period: 'early', strength: s };
    case 'avoid_period':
      return { type, start, end: start, strength: s };
    case 'after_ra':
    case 'before_ra':
      return { type, otherRaId: others[0]?.id ?? '', withinNights: 1, strength: s };
    case 'apart_from_ra':
      return { type, otherRaId: others[0]?.id ?? '', atLeastNights: 2, strength: s };
    case 'spread_out':
    case 'bunch_up':
      return { type, strength: s };
    case 'note_only':
      return { type, text: '' };
  }
}

function RuleRow({ rule, onChange, onDelete, others, start, end }: { rule: Rule; onChange: (r: Rule) => void; onDelete: () => void; others: Person[]; start: string; end: string }) {
  const r = rule as Rule & Record<string, unknown>;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2">
      <select className={sel} value={rule.type} onChange={(e) => onChange(blank(e.target.value as Rule['type'], others, start))}>
        {TYPES.map(([t, l]) => <option key={t} value={t}>{l}</option>)}
      </select>
      {(rule.type === 'prefer_weekday' || rule.type === 'avoid_weekday') && (
        <div className="flex flex-wrap gap-1">
          {DAYS.map((d, i) => (
            <label key={d} className="flex min-h-11 items-center gap-1 rounded border bg-white px-2 text-xs">
              <input
                type="checkbox"
                checked={rule.weekdays.includes(i as 0)}
                onChange={(e) => onChange({ ...rule, weekdays: (e.target.checked ? [...rule.weekdays, i] : rule.weekdays.filter((w) => w !== i)).sort() as typeof rule.weekdays })}
              />
              {d}
            </label>
          ))}
        </div>
      )}
      {rule.type === 'prefer_period' && (
        <select className={sel} value={typeof rule.period === 'string' ? rule.period : 'early'} onChange={(e) => onChange({ ...rule, period: e.target.value as 'early' })}>
          <option value="early">Early third</option>
          <option value="middle">Middle third</option>
          <option value="late">Late third</option>
        </select>
      )}
      {rule.type === 'avoid_period' && (
        <>
          <input type="date" className={sel} min={start} max={end} value={rule.start} onChange={(e) => onChange({ ...rule, start: e.target.value })} />
          <span className="text-sm">to</span>
          <input type="date" className={sel} min={start} max={end} value={rule.end} onChange={(e) => onChange({ ...rule, end: e.target.value })} />
        </>
      )}
      {'otherRaId' in rule && (
        <select className={sel} value={rule.otherRaId} onChange={(e) => onChange({ ...rule, otherRaId: e.target.value } as Rule)}>
          {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      {(rule.type === 'after_ra' || rule.type === 'before_ra') && (
        <label className="text-sm">
          within <input type="number" min={1} max={14} className={`${sel} w-16`} value={rule.withinNights} onChange={(e) => onChange({ ...rule, withinNights: Number(e.target.value) })} /> nights
        </label>
      )}
      {rule.type === 'apart_from_ra' && (
        <label className="text-sm">
          at least <input type="number" min={1} max={14} className={`${sel} w-16`} value={rule.atLeastNights} onChange={(e) => onChange({ ...rule, atLeastNights: Number(e.target.value) })} /> nights
        </label>
      )}
      {rule.type === 'note_only' ? (
        <input className={`${sel} flex-1`} value={rule.text} placeholder="Note for the admin" onChange={(e) => onChange({ ...rule, text: e.target.value })} />
      ) : (
        <select className={sel} value={String(r.strength)} onChange={(e) => onChange({ ...rule, strength: Number(e.target.value) as 1 } as Rule)}>
          <option value="1">Weak</option>
          <option value="2">Medium</option>
          <option value="3">Strong</option>
        </select>
      )}
      <button type="button" onClick={onDelete} className="min-h-11 rounded-lg px-3 text-sm text-red-700 hover:bg-red-50" aria-label="Delete rule">
        ✕
      </button>
    </div>
  );
}

function CommentCard({ item, termId, people, start, end, aiEnabled }: { item: Item; termId: string; people: Person[]; start: string; end: string; aiEnabled: boolean }) {
  const [rules, setRules] = useState<Rule[]>(item.rules);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const others = people.filter((p) => p.id !== item.userId);
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? '?';
  const save = (approved: boolean) =>
    startTransition(async () => {
      const res = await saveCommentRulesAction(termId, item.userId, rules, approved);
      setMsg('error' in res && res.error ? res.error : approved ? 'Approved ✓' : 'Saved (not approved).');
    });
  return (
    <section className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{item.name}</h3>
        <span className={`rounded px-2 py-0.5 text-xs ${item.approved ? 'bg-green-100 text-green-900' : 'bg-amber-100 text-amber-900'}`}>
          {item.approved ? 'Approved' : 'Needs review'}
        </span>
      </div>
      <blockquote className="mt-2 rounded-xl border-l-4 border-slate-300 bg-slate-50 p-3 text-sm italic">{item.text}</blockquote>
      {item.issues.map((i) => <p key={i} className="mt-1 text-xs text-amber-800">⚠ {i}</p>)}
      <ul className="mt-2 text-sm text-slate-700">{rules.map((r, i) => <li key={i}>• {describeRule(r, nameOf)}</li>)}</ul>
      <div className="mt-3 space-y-2">
        {rules.map((r, i) => (
          <RuleRow key={i} rule={r} others={others} start={start} end={end} onChange={(nr) => setRules(rules.map((x, j) => (j === i ? nr : x)))} onDelete={() => setRules(rules.filter((_, j) => j !== i))} />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btnSecondary} onClick={() => setRules([...rules, blank('prefer_weekday', others, start)])}>
          + Add rule
        </button>
        {aiEnabled && (
          <button type="button" className={btnSecondary} disabled={pending} onClick={() => startTransition(async () => {
            const res = await parseCommentsAction(termId, [item.userId]);
            setMsg('error' in res && res.error ? res.error : 'Re-parsed; reload to see the new suggestions.');
          })}>
            Re-parse with AI
          </button>
        )}
        <button type="button" className={btnSecondary} disabled={pending} onClick={() => save(false)}>Save</button>
        <button type="button" className={btnPrimary} disabled={pending} onClick={() => save(true)}>Approve</button>
      </div>
      {msg && <p role="status" className="mt-2 text-sm">{msg}</p>}
    </section>
  );
}

export function CommentsEditor({ termId, items, people, start, end, aiEnabled }: { termId: string; items: Item[]; people: Person[]; start: string; end: string; aiEnabled: boolean }) {
  return <>{items.map((it) => <CommentCard key={it.userId} item={it} termId={termId} people={people} start={start} end={end} aiEnabled={aiEnabled} />)}</>;
}
