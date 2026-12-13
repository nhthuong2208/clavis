-- PLAN §9.3: show database / Storage usage against the Supabase Free limits in Settings.
-- SECURITY DEFINER so it can read pg_database_size and storage.objects; returns no row
-- unless the caller is the app owner.
create or replace function public.storage_usage()
returns table (db_bytes bigint, storage_bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    pg_catalog.pg_database_size(pg_catalog.current_database()),
    coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o), 0)::bigint
  where (select private.is_owner());
$$;

revoke all on function public.storage_usage() from public, anon;
grant execute on function public.storage_usage() to authenticated;
