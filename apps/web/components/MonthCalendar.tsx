'use client';

import { addDays, dayNumber, fromDayNumber, weekdayOf } from '@ra/engine';
import { useState } from 'react';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export type DayRender = (date: string, inRange: boolean) => React.ReactNode;

/** Months between start and end, as [year, monthIndex]. */
function monthsBetween(start: string, end: string): [number, number][] {
  const out: [number, number][] = [];
  let y = Number(start.slice(0, 4));
  let m = Number(start.slice(5, 7)) - 1;
  const ey = Number(end.slice(0, 4));
  const em = Number(end.slice(5, 7)) - 1;
  while (y < ey || (y === ey && m <= em)) {
    out.push([y, m]);
    m++;
    if (m > 11) {
      m = 0;
      y++;
    }
  }
  return out;
}

function Month({ year, month, start, end, renderDay }: { year: number; month: number; start: string; end: string; renderDay: DayRender }) {
  const first = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const lead = weekdayOf(first);
  const days: string[] = [];
  for (let d = first; d.slice(5, 7) === first.slice(5, 7); d = addDays(d, 1)) days.push(d);
  const s = dayNumber(start);
  const e = dayNumber(end);
  return (
    <div>
      <h3 className="mb-2 text-center font-semibold">
        {MONTHS[month]} {year}
      </h3>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-500">
        {DOW.map((d, i) => (
          <div key={i}>{d}</div>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <div key={`pad${i}`} />
        ))}
        {days.map((d) => {
          const n = dayNumber(d);
          return <div key={d}>{renderDay(d, n >= s && n <= e)}</div>;
        })}
      </div>
    </div>
  );
}

/**
 * Phone: one month at a time with arrows (and swipe). Laptop: all months,
 * two per row.
 */
export function MonthCalendar({ start, end, renderDay, initialDate }: { start: string; end: string; renderDay: DayRender; initialDate?: string }) {
  const months = monthsBetween(start, end);
  const initial = initialDate ? Math.max(0, months.findIndex(([y, m]) => y === Number(initialDate.slice(0, 4)) && m === Number(initialDate.slice(5, 7)) - 1)) : 0;
  const [i, setI] = useState(initial);
  const [touchX, setTouchX] = useState<number | null>(null);
  const cur = months[Math.min(i, months.length - 1)]!;
  const go = (d: number) => setI((x) => Math.max(0, Math.min(months.length - 1, x + d)));
  return (
    <>
      <div
        className="md:hidden"
        onTouchStart={(e) => setTouchX(e.touches[0]?.clientX ?? null)}
        onTouchEnd={(e) => {
          const x = e.changedTouches[0]?.clientX;
          if (touchX !== null && x !== undefined && Math.abs(x - touchX) > 60) go(x < touchX ? 1 : -1);
          setTouchX(null);
        }}
      >
        <div className="mb-2 flex items-center justify-between">
          <button type="button" onClick={() => go(-1)} disabled={i === 0} className="min-h-11 min-w-11 rounded-lg text-2xl disabled:opacity-30" aria-label="Previous month">
            ‹
          </button>
          <span className="text-sm text-slate-500">
            Month {i + 1} of {months.length}
          </span>
          <button type="button" onClick={() => go(1)} disabled={i === months.length - 1} className="min-h-11 min-w-11 rounded-lg text-2xl disabled:opacity-30" aria-label="Next month">
            ›
          </button>
        </div>
        <Month year={cur[0]} month={cur[1]} start={start} end={end} renderDay={renderDay} />
      </div>
      <div className="hidden gap-8 md:grid md:grid-cols-2">
        {months.map(([y, m]) => (
          <Month key={`${y}-${m}`} year={y} month={m} start={start} end={end} renderDay={renderDay} />
        ))}
      </div>
    </>
  );
}

export function dayOfMonth(date: string): number {
  return Number(date.slice(8, 10));
}
export { fromDayNumber };
