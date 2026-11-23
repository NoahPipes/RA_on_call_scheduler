'use client';

import type { Assignments, Night } from '@ra/engine';
import { useState } from 'react';
import { MonthCalendar, dayOfMonth } from '@/components/MonthCalendar';
import { card } from '@/components/ui';

export function FullSchedule({ nights, assignments, names, me, start, end }: { nights: Night[]; assignments: Assignments; names: Record<string, string>; me: string; start: string; end: string }) {
  const [filter, setFilter] = useState('');
  const byDate = new Map(nights.map((n) => [n.date, n]));
  const first = (id: string) => (names[id] ?? '?').split(' ')[0];
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Full schedule</h2>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 px-2 text-sm" aria-label="Filter by RA">
          <option value="">Everyone</option>
          {Object.entries(names).sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>
      </div>
      <div className="mt-3">
        <MonthCalendar
          start={start}
          end={end}
          renderDay={(d, inRange) => {
            const n = byDate.get(d);
            const ids = assignments[d] ?? [];
            if (!inRange || !n) return <div className="flex h-14 items-start justify-center pt-1 text-xs text-slate-300">{dayOfMonth(d)}</div>;
            const shown = filter ? ids.filter((x) => x === filter) : ids;
            const mine = ids.includes(me);
            return (
              <div className={`flex h-14 flex-col items-center overflow-hidden rounded-lg px-0.5 pt-1 text-[11px] leading-tight ring-1 ring-slate-200 ${mine ? 'bg-gold font-semibold text-black ring-gold-dark' : n.isWeekend ? 'bg-amber-50' : 'bg-white'} ${filter && shown.length === 0 ? 'opacity-30' : ''}`}>
                <span className={mine ? 'text-black/60' : 'text-slate-400'}>
                  {dayOfMonth(d)}
                  {n.finals && <span title="Finals week: longer shift" className={`ml-1 rounded px-1 text-[8px] font-bold text-white ${mine ? 'bg-black' : 'bg-amber-500'}`}>F</span>}
                </span>
                {shown.map((id) => <span key={id} className="w-full truncate text-center">{first(id)}</span>)}
              </div>
            );
          }}
        />
      </div>
      <p className="mt-2 text-xs text-slate-500">Your nights are gold. Shaded cream = weekend. F = finals-week (longer) shift.</p>
    </section>
  );
}
