'use client';

import { useState, useTransition } from 'react';
import { btnPrimary, btnSecondary, card } from '@/components/ui';
import { createAccessCodeAction, createAllAccessCodesAction, type IssuedCode, type IssueResult } from './access-actions';

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="min-h-9 rounded-lg border border-slate-300 px-2 text-xs hover:bg-slate-50"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          window.prompt('Copy this:', text);
        }
      }}
    >
      {done ? 'Copied ✓' : label}
    </button>
  );
}

function expires(iso?: string) {
  return iso ? new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '';
}

/** Codes for everyone, with a printable sheet. */
export function AccessCodesPanel() {
  const [res, setRes] = useState<IssueResult | null>(null);
  const [pending, start] = useTransition();
  const print = () => {
    document.body.classList.add('printing-codes');
    const done = () => (document.body.classList.remove('printing-codes'), window.removeEventListener('afterprint', done));
    window.addEventListener('afterprint', done);
    window.print();
  };
  return (
    <section className={card}>
      <h2 className="font-semibold">Sign-in codes (no email needed)</h2>
      <p className="mt-1 text-sm text-slate-600">
        A one-time code lets someone sign in without waiting for an email. It works once, expires after a few days, and is shown only now: copy or print it. Making a new code cancels that person&apos;s older unused ones.
        You can also make a code for just one person with the <b>Sign-in code</b> button on their row below.
      </p>
      <button
        type="button"
        className={`${btnSecondary} mt-3`}
        disabled={pending}
        onClick={() => {
          if (window.confirm('Make new codes for everyone on the roster? Any unused codes they already have will stop working.')) start(async () => setRes(await createAllAccessCodesAction()));
        }}
      >
        {pending ? 'Making codes…' : 'Make codes for everyone'}
      </button>
      {res?.error && <p role="alert" className="mt-2 text-sm text-red-700">{res.error}</p>}
      {res?.items && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-2" data-no-print>
            <button type="button" className={btnPrimary} onClick={print}>
              Print sheet
            </button>
            <CopyButton label="Copy all (names + codes)" text={res.items.map((i) => `${i.name}: ${i.code}`).join('\n')} />
            <button type="button" className={btnSecondary} onClick={() => setRes(null)}>
              Hide codes
            </button>
          </div>
          <div id="codes-sheet" className="mt-3">
            <h3 className="hidden font-semibold print:block">RA On-Call Scheduler: your sign-in code (valid until {expires(res.expiresAt)})</h3>
            <ul className="grid gap-2 md:grid-cols-2 print:grid-cols-2">
              {res.items.map((i) => (
                <li key={i.userId} className="rounded-xl border border-slate-200 p-3" style={{ breakInside: 'avoid' }}>
                  <p className="font-medium">{i.name}</p>
                  <p className="text-xs text-slate-500">{i.email}</p>
                  <p className="mt-1 font-mono text-lg font-bold tracking-widest">{i.code}</p>
                  <p className="mt-1 hidden break-all text-[10px] text-slate-500 print:block">{i.link}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5" data-no-print>
                    <CopyButton label="Copy code" text={i.code} />
                    <CopyButton label="Copy sign-in link" text={i.link} />
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-slate-500">Valid until {expires(res.expiresAt)}. To use one: open the sign-in page, choose &quot;I have an access code instead&quot;, and enter email + code, or open the link.</p>
          </div>
        </div>
      )}
    </section>
  );
}

/** A code for one person, shown right under their row. */
export function CodeButton({ userId, name }: { userId: string; name: string }) {
  const [item, setItem] = useState<IssuedCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <div className="w-full md:w-auto">
      <button
        type="button"
        className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await createAccessCodeAction(userId);
            setError(r.error ?? null);
            setItem(r.items?.[0] ?? null);
            setExpiresAt(r.expiresAt);
          })
        }
        aria-label={`Make a sign-in code for ${name}`}
      >
        Sign-in code
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
      {item && (
        <div className="mt-2 rounded-xl bg-slate-50 p-3 text-sm">
          <p>
            <span className="font-mono text-base font-bold tracking-widest">{item.code}</span>
            <span className="ml-2 text-xs text-slate-500">valid until {expires(expiresAt)}, works once</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <CopyButton label="Copy code" text={item.code} />
            <CopyButton label="Copy sign-in link" text={item.link} />
            <button type="button" className="min-h-9 rounded-lg px-2 text-xs text-slate-600 hover:bg-white" onClick={() => setItem(null)}>
              Hide
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
