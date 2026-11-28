-- Private bucket for certificates and receipts. Object names start with the
-- property id: '<property_id>/<random>-<filename>'. Access follows the
-- property's row-level security, and files are only ever served through
-- short-lived signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;

create policy documents_read on storage.objects
  for select to authenticated
  using (bucket_id = 'documents'
         and public.can_access_property(public.try_uuid((storage.foldername(name))[1])));

create policy documents_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents'
              and public.can_access_property(public.try_uuid((storage.foldername(name))[1])));

create policy documents_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents'
         and public.can_access_property(public.try_uuid((storage.foldername(name))[1])));
