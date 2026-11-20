'use client';

import { useEffect, useState } from 'react';

/** Shows a timestamp in the viewer's own time zone (server time zones differ). */
export function LocalTime({ iso, fallback = 'not set' }: { iso: string | null; fallback?: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (iso) setText(new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));
  }, [iso]);
  if (!iso) return <>{fallback}</>;
  return <time dateTime={iso}>{text ?? iso.slice(0, 16).replace('T', ' ')}</time>;
}

/** datetime-local input that submits a real ISO timestamp (interpreted in the browser's time zone). */
export function DateTimeInput({ name, defaultIso, className }: { name: string; defaultIso: string | null; className?: string }) {
  const toLocal = (iso: string) => {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const [local, setLocal] = useState('');
  useEffect(() => setLocal(defaultIso ? toLocal(defaultIso) : ''), [defaultIso]);
  return (
    <>
      <input type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} className={className} />
      <input type="hidden" name={name} value={local ? new Date(local).toISOString() : ''} />
    </>
  );
}
