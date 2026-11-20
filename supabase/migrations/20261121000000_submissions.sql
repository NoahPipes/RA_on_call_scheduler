-- Phase 5: submit/draft status, and fake (simulator) users.

-- Fake RAs created by the admin's Simulator page. They can never sign in
-- (the app refuses them and their emails use the reserved .invalid domain).
alter table public.users add column is_fake boolean not null default false;

-- Roster names for comment hints: real, active people only.
create or replace function public.roster_names()
returns table (id uuid, first_name text, last_name text)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.first_name, u.last_name from public.users u
  where u.active and not u.is_fake and public.is_active_user()
  order by u.first_name, u.last_name
$$;

-- Names of the people in one term (for the published schedule), members only.
create function public.term_roster(t uuid)
returns table (id uuid, first_name text, last_name text)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.first_name, u.last_name
  from public.term_members m join public.users u on u.id = m.user_id
  where m.term_id = t and (public.is_term_member(t) or public.is_admin())
  order by u.first_name, u.last_name
$$;

-- The RA marks their own form submitted (true) or back to draft (false),
-- only while they may still edit it.
create function public.set_submitted(t uuid, submitted boolean)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare stamp timestamptz := case when submitted then now() else null end;
begin
  if not public.can_edit_submission(t) then
    raise exception 'Submissions for this term are closed.';
  end if;
  update public.term_members set submitted_at = stamp
  where term_id = t and user_id = (select auth.uid());
  return stamp;
end
$$;

revoke execute on function public.term_roster(uuid), public.set_submitted(uuid, boolean) from anon, public;
grant execute on function public.term_roster(uuid), public.set_submitted(uuid, boolean) to authenticated;
