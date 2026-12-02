alter table public.maintenance_reports
  add column if not exists attachment_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'maintenance-report-photos',
  'maintenance-report-photos',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Residents upload maintenance report photos" on storage.objects;
create policy "Residents upload maintenance report photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'maintenance-report-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Residents and owners read maintenance report photos" on storage.objects;
create policy "Residents and owners read maintenance report photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'maintenance-report-photos'
    and exists (
      select 1
      from public.maintenance_reports report
      where report.attachment_path = storage.objects.name
        and (
          report.resident_id = (select auth.uid())
          or exists (
            select 1
            from public.properties property
            where property.id = report.property_id
              and property.owner_id = (select auth.uid())
          )
        )
    )
  );

drop policy if exists "Residents clean up unlinked maintenance report photos" on storage.objects;
create policy "Residents clean up unlinked maintenance report photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'maintenance-report-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (
      select 1
      from public.maintenance_reports report
      where report.attachment_path = storage.objects.name
        and report.resident_id = (select auth.uid())
    )
  );
