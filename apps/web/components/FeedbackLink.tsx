'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** "Send feedback" that remembers which page the person was on. */
export function FeedbackLink() {
  const path = usePathname();
  const from = path && path !== '/feedback' ? `?from=${encodeURIComponent(path)}` : '';
  return (
    <Link href={`/feedback${from}`} className="font-medium underline decoration-gold decoration-2 underline-offset-2 hover:text-black">
      Send feedback
    </Link>
  );
}
