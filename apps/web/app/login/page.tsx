import { LoginForm } from './LoginForm';

const NOTICES: Record<string, string> = {
  expired: 'Your session ended after 30 days. Please sign in again.',
  removed: "You've been signed out because your account is no longer active.",
  signedout: "You're signed out.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const { reason } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <h1 className="text-2xl font-semibold text-brand">RA On-Call Scheduler</h1>
      <p className="mb-6 mt-1 text-slate-600">Sign in with the email your hall director added.</p>
      <LoginForm notice={reason ? NOTICES[reason] : undefined} />
    </main>
  );
}
