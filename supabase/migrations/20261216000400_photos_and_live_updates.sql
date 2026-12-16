-- The private photo folder and the private live channel. Both use parts that only real Supabase has: storage.buckets,
-- storage.objects and realtime.messages. The tests bring small copies, so these rules are tested, but not the services behind them.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 4194304, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Files are named <owner_id>/<photo id>.jpg. The server acts with the caller's own token here, so these rules decide.
create policy "Owners see their photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select app.session_live()));
create policy "Owners add their photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select app.session_live()));
create policy "Owners remove their photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select app.session_live()));

-- Messages go to the topic owner:<owner_id>. Only that owner may listen, and nobody signed in may send.
create policy "Owners hear their changes" on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select realtime.topic()) = 'owner:' || (select auth.uid())::text and (select app.session_live()));
