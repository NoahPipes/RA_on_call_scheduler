'use client';

import { useActionState } from 'react';
import { btnPrimary } from '@/components/ui';
import { accessLinkAction, type AccessLinkState } from './actions';

export function AccessButton({ code }: { code: string }) {
  const [state, action, pending] = useActionState<AccessLinkState, FormData>(accessLinkAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="code" value={code} />
      <button className={`${btnPrimary} w-full text-lg`} disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
      {state.error && <p role="alert" className="mt-3 text-sm text-red-700">{state.error}</p>}
    </form>
  );
}
