-- Optional for projects without a database-backed health endpoint.
-- Run once in the project's SQL Editor. No application tables are needed.
begin;
create function public.awaken_ping()
returns boolean
language sql stable security invoker
set search_path = ''
as $$ select true $$;
revoke all on function public.awaken_ping() from public, authenticated;
grant execute on function public.awaken_ping() to anon;
commit;
