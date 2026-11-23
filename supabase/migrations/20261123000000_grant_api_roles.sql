-- Newer Supabase projects no longer auto-grant table privileges to the API roles,
-- so grant them explicitly. Row Level Security (enabled on every table, with
-- policies in the first migration) still decides which rows each person can touch.
--   service_role  = the server's secret key (bypasses RLS, needs the grants)
--   authenticated = signed-in people (RLS limits them)
--   anon          = signed-out visitors: nothing
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to service_role;
-- Sign-in bookkeeping is server-only: signed-in people never touch it directly.
revoke all on public.otp_requests from authenticated;
revoke all on all tables in schema public from anon;
