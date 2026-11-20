'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  ['settings', 'Settings'],
  ['members', 'Members'],
  ['submissions', 'Submissions'],
  ['comments', 'Comments'],
  ['generate', 'Generate'],
  ['results', 'Results'],
  ['export', 'Export'],
] as const;

export function TermTabs({ termId }: { termId: string }) {
  const path = usePathname();
  return (
    <nav className="-mx-4 mt-4 overflow-x-auto px-4">
      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map(([slug, name]) => {
          const href = `/admin/terms/${termId}/${slug}`;
          const active = path.startsWith(href) || (slug === 'results' && path.includes('/schedules/'));
          return (
            <Link
              key={slug}
              href={href}
              className={`whitespace-nowrap px-3 py-3 text-sm font-medium ${active ? 'border-b-2 border-brand text-brand' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {name}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
