'use client';

import { useActionState } from 'react';
import { useState } from 'react';
import { accessCodeLoginAction, loginAction, type AccessState, type LoginState } from './actions';

const input =
  'mt-1 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-lg outline-none focus:border-black focus:ring-2 focus:ring-gold/60';
const primary =
  'mt-4 w-full rounded-xl bg-gold px-4 py-3 text-lg font-bold text-black hover:bg-gold-dark disabled:opacity-60';

function AccessCodeForm({ onBack }: { onBack: () => void }) {
  const [state, action, pending] = useActionState<AccessState, FormData>(accessCodeLoginAction, {});
  return (
    <form action={action}>
      <p className="mb-4 rounded-xl bg-sky-50 p-3 text-sm text-sky-900">
        Use the access code your hall director gave you. It works once and expires after a few days. No email is needed.
      </p>
      <label className="block text-sm font-medium text-slate-700">
        Email
        <input className={input} type="email" name="email" autoComplete="email" inputMode="email" required placeholder="you@umsystem.edu" />
      </label>
      <label className="mt-4 block text-sm font-medium text-slate-700">
        Access code
        <input className={`${input} font-mono uppercase tracking-widest`} name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={14} required placeholder="ABCDE-FGHJK" />
      </label>
      {state.error && <p role="alert" className="mt-2 text-sm text-red-700">{state.error}</p>}
      <button className={primary} disabled={pending}>
        {pending ? 'Checking…' : 'Sign in'}
      </button>
      <button type="button" onClick={onBack} className="mt-3 w-full rounded-xl px-4 py-3 text-sm text-slate-600 hover:bg-slate-100">
        Email me a code instead
      </button>
    </form>
  );
}

export function LoginForm({ notice }: { notice?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, { step: 'email', email: '' });
  const [useAccessCode, setUseAccessCode] = useState(false);

  if (useAccessCode) return <AccessCodeForm onBack={() => setUseAccessCode(false)} />;

  if (state.step === 'email') {
    return (
      <form action={action}>
        {notice && <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{notice}</p>}
        <input type="hidden" name="intent" value="request" />
        <label className="block text-sm font-medium text-slate-700">
          Email
          <input
            className={input}
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            required
            defaultValue={state.email}
            placeholder="you@umsystem.edu"
          />
        </label>
        {state.error && <p role="alert" className="mt-2 text-sm text-red-700">{state.error}</p>}
        <button className={primary} disabled={pending}>
          {pending ? 'Sending…' : 'Email me a code'}
        </button>
        <button type="button" onClick={() => setUseAccessCode(true)} className="mt-3 w-full rounded-xl px-4 py-3 text-sm text-slate-600 hover:bg-slate-100">
          I have an access code instead
        </button>
      </form>
    );
  }

  return (
    <div>
      <p className="mb-4 rounded-xl bg-sky-50 p-3 text-sm text-sky-900">{state.message}</p>
      <form action={action}>
        <input type="hidden" name="intent" value="verify" />
        <input type="hidden" name="email" value={state.email} />
        <label className="block text-sm font-medium text-slate-700">
          6-digit code sent to {state.email}
          <input
            className={`${input} tracking-[0.4em]`}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]*"
            maxLength={8}
            required
            autoFocus
            placeholder="123456"
          />
        </label>
        {state.error && <p role="alert" className="mt-2 text-sm text-red-700">{state.error}</p>}
        <button className={primary} disabled={pending}>
          {pending ? 'Checking…' : 'Sign in'}
        </button>
      </form>
      <form action={action}>
        <input type="hidden" name="intent" value="restart" />
        <button className="mt-3 w-full rounded-xl px-4 py-3 text-sm text-slate-600 hover:bg-slate-100" disabled={pending}>
          Use a different email or get a new code
        </button>
        <p className="mt-2 text-center text-xs text-slate-500">No email after a minute? Check junk, then ask for a new code.</p>
      </form>
    </div>
  );
}
