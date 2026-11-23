import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RA On-Call Scheduler',
  description: 'Submit on-call night preferences and see the schedule.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#1f4e79' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
