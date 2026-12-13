-- PLAN §9.2: weekly backups (.json.gz) in a private `backups` bucket.
-- The cron job writes with the service role; the owner can list, download and delete
-- from Settings (and upload, for "Backup ngay" fallbacks).
insert into storage.buckets (id, name, public)
values ('backups', 'backups', false)
on conflict (id) do nothing;

create policy backups_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'backups' and (select private.is_owner()));
create policy backups_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'backups' and (select private.is_owner()));
create policy backups_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'backups' and (select private.is_owner()));
