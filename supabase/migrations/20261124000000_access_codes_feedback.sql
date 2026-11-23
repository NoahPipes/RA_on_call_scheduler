-- Admin-issued sign-in codes (an alternative to emailed codes) and a feedback box.

-- Access codes: the admin creates a one-time code for an RA (shown once, never stored in
-- plain text). Typing it, or opening a link containing it, signs that RA in without email.
-- Server-only: RLS on and no policies, so only the server's secret key can touch it.
create table public.access_codes (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  -- Keyed hash of the code (HMAC with a server secret); the code itself is not stored.
  code_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  failed_attempts integer not null default 0,
  created_by uuid references public.users (id) on delete set null
);
create index access_codes_user_idx on public.access_codes (user_id);
alter table public.access_codes enable row level security;
revoke all on public.access_codes from anon, authenticated;
grant select, insert, update, delete on public.access_codes to service_role;
grant usage, select on sequence public.access_codes_id_seq to service_role;

-- Feedback from people trying the app (pilot). RAs can send; only admins can read.
create table public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  term_id uuid references public.terms (id) on delete set null,
  page text not null default '' check (length(page) <= 300),
  message text not null check (length(trim(message)) between 1 and 2000),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon;
grant select, insert, update, delete on public.feedback to authenticated, service_role;
grant usage, select on sequence public.feedback_id_seq to authenticated, service_role;
create policy "feedback: insert own" on public.feedback for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_active_user());
create policy "feedback: admin all" on public.feedback for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
