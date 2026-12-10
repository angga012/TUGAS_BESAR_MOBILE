-- Migration: 20261211_shared_resident_reports.sql
-- Tujuan: Mengizinkan sesama penghuni dalam satu properti (property_id sama)
-- untuk membaca laporan kerusakan dan foto lampiran milik penghuni lain,
-- sementara Admin/Pemilik tetap melihat seluruh laporan propertinya.

drop policy if exists "Residents can read property maintenance reports" on public.maintenance_reports;
create policy "Residents can read property maintenance reports"
  on public.maintenance_reports for select to authenticated
  using (
    resident_id = (select auth.uid())
    or exists (
      select 1 from public.users
      where users.id = (select auth.uid())
        and users.role = 'penghuni'
        and users.property_id = maintenance_reports.property_id
    )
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
            from public.users u
            where u.id = (select auth.uid())
              and u.role = 'penghuni'
              and u.property_id = report.property_id
          )
          or exists (
            select 1
            from public.properties property
            where property.id = report.property_id
              and property.owner_id = (select auth.uid())
          )
        )
    )
  );
