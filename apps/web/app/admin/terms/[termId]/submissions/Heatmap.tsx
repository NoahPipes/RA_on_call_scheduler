'use client';

import type { Night } from '@ra/engine';
import { useState } from 'react';
import { MonthCalendar, dayOfMonth } from '@/components/MonthCalendar';
import { card } from '@/components/ui';

type Counts = Record<string, { top: number; backup: number; blackout: number }>;
const COLORS = { top: [22, 163, 74], backup: [37, 99, 235], blackout: [71, 85, 105] } as const;

export function Heatmap({ start, end, nights, counts, raCount }: { start: string; end: string; nights: Night[]; counts: Counts; raCount: number }) {
  const [kind, setKind] = useState<'top' | 'backup' | 'blackout'>('top');
  const byDate = new Map(nights.map((n) => [n.date, n]));
  const max = Math.max(1, ...Object.values(counts).map((c) => c[kind]));
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">How many RAs chose each night</h2>
        <div className="flex gap-1">
          {(['top', 'backup', 'blackout'] as const).map((k) => (
            <button key={k} onClick={() => setKind(k)} className={`min-h-11 rounded-lg px-3 text-sm ${kind === k ? 'bg-brand text-white' : 'bg-slate-100'}`}>
              {k === 'top' ? 'Top picks' : k === 'backup' ? 'Backups' : 'Blackouts'}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-500">Darker = more RAs. A red outline means too few RAs are left for that night (everyone else blacked it out).</p>
      <div className="mt-4">
        <MonthCalendar
          start={start}
          end={end}
          renderDay={(d, inRange) => {
            const n = byDate.get(d);
            if (!inRange || !n) return <div className="flex h-11 items-center justify-center text-xs text-slate-300">{dayOfMonth(d)}</div>;
            const c = counts[d] ?? { top: 0, backup: 0, blackout: 0 };
            const v = c[kind];
            const [r, g, b] = COLORS[kind];
            const problem = raCount - c.blackout < n.required;
            return (
              <div
                title={`${d}: ${c.top} top, ${c.backup} backup, ${c.blackout} blackout`}
                className={`flex h-11 flex-col items-center justify-center rounded-lg text-xs ${problem ? 'ring-2 ring-red-600' : ''} ${n.isWeekend ? 'font-semibold' : ''}`}
                style={{ background: `rgba(${r},${g},${b},${v === 0 ? 0.04 : 0.15 + (0.75 * v) / max})`, color: v / max > 0.6 ? 'white' : undefined }}
              >
                <span>{dayOfMonth(d)}</span>
                <span className="text-[10px]">{v}</span>
              </div>
            );
          }}
        />
      </div>
    </section>
  );
}
