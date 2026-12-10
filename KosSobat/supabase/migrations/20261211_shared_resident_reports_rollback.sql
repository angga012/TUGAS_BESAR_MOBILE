-- Rollback untuk migration 20261211_shared_resident_reports.sql
-- Mengembalikan RLS maintenance_reports dan storage.objects ke kondisi sebelumnya.

drop policy if exists "Residents can read property maintenance reports" on public.maintenance_reports;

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
