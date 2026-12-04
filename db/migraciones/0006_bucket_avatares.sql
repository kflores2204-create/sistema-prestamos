-- 0006 · Fotos de perfil — SOLO DEMO por ahora
-- Bucket publico de lectura (las fotos son avatares); cada usuario solo escribe en su carpeta <user_id>/.
-- Limite 1 MB, solo jpeg/png/webp (la app reduce la foto a ~256 px antes de subirla).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares', 'avatares', true, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types, public = true;

drop policy if exists avatares_insert_propio on storage.objects;
drop policy if exists avatares_update_propio on storage.objects;
drop policy if exists avatares_delete_propio on storage.objects;

create policy avatares_insert_propio on storage.objects for insert to authenticated
  with check (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatares_update_propio on storage.objects for update to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatares_delete_propio on storage.objects for delete to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text);
