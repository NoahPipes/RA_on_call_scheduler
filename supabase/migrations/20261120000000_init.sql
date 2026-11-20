-- RA On-Call Scheduler: initial schema (spec section 9) with Row Level Security.
--
-- Access model:
--   * RAs read/write only their own preferences and comments (while the term is
--     collecting and before the deadline), and read published schedules.
--   * Admins can do everything.
--   * Inactive users can do nothing, even with a still-valid login token.
--   * The anon role (not signed in) can do nothing.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('admin', 'ra');
create type public.term_status as enum ('draft', 'collecting', 'generating', 'published');
create type public.preference_kind as enum ('top', 'backup', 'blackout');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique check (email = lower(email)),
  first_name text not null check (length(trim(first_name)) > 0),
  last_name text not null default '',
  role public.user_role not null default 'ra',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.terms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date not null,
  end_date date not null,
  -- Every setting from spec section 3 + score weights (TermSettings in @ra/engine).
  settings jsonb not null default '{}'::jsonb,
  submission_deadline timestamptz,
  status public.term_status not null default 'draft',
  -- Simulator sandbox terms (phase 7) are filled with fake RAs and never email anyone.
  is_sandbox boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table public.term_members (
  term_id uuid not null references public.terms (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  -- Lets the admin leave someone off one term without deleting them.
  is_participating boolean not null default true,
  -- Set when the RA presses Submit (null = draft / not submitted).
  submitted_at timestamptz,
  primary key (term_id, user_id)
);

create table public.night_overrides (
  term_id uuid not null references public.terms (id) on delete cascade,
  date date not null,
  -- 0 = excluded night; null = use the term default.
  required_count integer check (required_count is null or required_count >= 0),
  -- Admin can mark any night weekend / not weekend; null = use weekday rule.
  is_weekend boolean,
  -- Spec lists a single locked_user_id; an array also covers 2-RA nights.
  locked_user_ids uuid[] not null default '{}',
  forbidden_user_ids uuid[] not null default '{}',
  primary key (term_id, date)
);

create table public.preferences (
  term_id uuid not null references public.terms (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  date date not null,
  kind public.preference_kind not null,
  primary key (term_id, user_id, date)
);

create table public.comments (
  term_id uuid not null references public.terms (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  text text not null default '' check (length(text) <= 2000),
  parsed_rules jsonb,
  parse_issues jsonb,
  approved boolean not null default false,
  parsed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (term_id, user_id)
);

create table public.runs (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references public.terms (id) on delete cascade,
  seed bigint not null,
  settings_snapshot jsonb not null,
  started_at timestamptz not null default now(),
  duration_ms integer,
  schedules_found integer,
  feasibility_report jsonb,
  created_by uuid references public.users (id) on delete set null
);

create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.runs (id) on delete cascade,
  -- Denormalised from runs so "one published schedule per term" can be a unique index.
  term_id uuid not null references public.terms (id) on delete cascade,
  rank integer not null,
  base_score double precision not null,
  comment_score double precision not null default 0,
  assignments jsonb not null,
  per_ra_stats jsonb not null,
  rule_results jsonb not null default '[]'::jsonb,
  is_published boolean not null default false
);
create unique index schedules_one_published_per_term on public.schedules (term_id) where is_published;
create index schedules_run_idx on public.schedules (run_id);

-- Sign-in code requests, for the spec's limits (5 requests per email per hour,
-- 5 wrong guesses per code). Server-only: RLS on, no policies.
create table public.otp_requests (
  id bigint generated always as identity primary key,
  email text not null,
  requested_at timestamptz not null default now(),
  failed_attempts integer not null default 0,
  -- Set when the code was used to sign in (it can't be used again).
  used_at timestamptz
);
create index otp_requests_email_time on public.otp_requests (email, requested_at desc);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so policies can call them without recursion)
-- ---------------------------------------------------------------------------
create function public.is_active_user() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.users where id = (select auth.uid()) and active) $$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.users where id = (select auth.uid()) and active and role = 'admin') $$;

create function public.is_term_member(t uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.term_members m join public.users u on u.id = m.user_id
    where m.term_id = t and m.user_id = (select auth.uid()) and u.active
  )
$$;

-- True while the signed-in RA may edit their own submission for term t.
create function public.can_edit_submission(t uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.term_members m
    join public.users u on u.id = m.user_id
    join public.terms tm on tm.id = m.term_id
    where m.term_id = t and m.user_id = (select auth.uid()) and u.active and m.is_participating
      and tm.status = 'collecting'
      and (tm.submission_deadline is null or now() < tm.submission_deadline)
  )
$$;

-- First/last names of active RAs (comment hints, full schedule). No emails.
create function public.roster_names()
returns table (id uuid, first_name text, last_name text)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.first_name, u.last_name from public.users u
  where u.active and public.is_active_user()
  order by u.first_name, u.last_name
$$;

-- ---------------------------------------------------------------------------
-- Comments: RAs may only change their text; editing text un-approves the rules.
-- ---------------------------------------------------------------------------
create function public.comments_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() and coalesce(current_setting('role', true), '') <> 'service_role' then
    if tg_op = 'INSERT' then
      new.parsed_rules := null;
      new.parse_issues := null;
      new.approved := false;
      new.parsed_at := null;
    else
      new.parsed_rules := old.parsed_rules;
      new.parse_issues := old.parse_issues;
      new.approved := old.approved;
      new.parsed_at := old.parsed_at;
    end if;
  end if;
  if tg_op = 'UPDATE' and new.text is distinct from old.text then
    new.approved := false;
  end if;
  new.updated_at := now();
  return new;
end
$$;
create trigger comments_guard before insert or update on public.comments
for each row execute function public.comments_guard();

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;
create trigger terms_touch before update on public.terms
for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.terms enable row level security;
alter table public.term_members enable row level security;
alter table public.night_overrides enable row level security;
alter table public.preferences enable row level security;
alter table public.comments enable row level security;
alter table public.runs enable row level security;
alter table public.schedules enable row level security;
alter table public.otp_requests enable row level security;

-- Signed-out visitors get nothing, whatever the policies say.
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.is_active_user(), public.is_admin(), public.is_term_member(uuid),
  public.can_edit_submission(uuid), public.roster_names() to authenticated;
-- Only the server (service role) touches sign-in bookkeeping.
revoke all on public.otp_requests from authenticated;

-- users
create policy "users: read self" on public.users for select to authenticated
  using (id = (select auth.uid()) and active);
create policy "users: admin all" on public.users for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- terms
create policy "terms: members read" on public.terms for select to authenticated
  using (status <> 'draft' and public.is_term_member(id));
create policy "terms: admin all" on public.terms for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- term_members
create policy "term_members: read own" on public.term_members for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_user());
create policy "term_members: admin all" on public.term_members for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- night_overrides (RAs need excluded nights for their calendar)
create policy "night_overrides: members read" on public.night_overrides for select to authenticated
  using (public.is_term_member(term_id));
create policy "night_overrides: admin all" on public.night_overrides for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- preferences
create policy "preferences: read own" on public.preferences for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_user());
create policy "preferences: insert own while open" on public.preferences for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_edit_submission(term_id));
create policy "preferences: update own while open" on public.preferences for update to authenticated
  using (user_id = (select auth.uid()) and public.can_edit_submission(term_id))
  with check (user_id = (select auth.uid()) and public.can_edit_submission(term_id));
create policy "preferences: delete own while open" on public.preferences for delete to authenticated
  using (user_id = (select auth.uid()) and public.can_edit_submission(term_id));
create policy "preferences: admin all" on public.preferences for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- comments
create policy "comments: read own" on public.comments for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_user());
create policy "comments: insert own while open" on public.comments for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_edit_submission(term_id));
create policy "comments: update own while open" on public.comments for update to authenticated
  using (user_id = (select auth.uid()) and public.can_edit_submission(term_id))
  with check (user_id = (select auth.uid()) and public.can_edit_submission(term_id));
create policy "comments: admin all" on public.comments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- runs: admin only
create policy "runs: admin all" on public.runs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- schedules: admin all; members read the published one
create policy "schedules: members read published" on public.schedules for select to authenticated
  using (is_published and public.is_term_member(term_id));
create policy "schedules: admin all" on public.schedules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
