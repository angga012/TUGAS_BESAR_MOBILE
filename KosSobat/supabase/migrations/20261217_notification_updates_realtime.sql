-- Migration: 20261217_notification_updates_realtime.sql
-- Tujuan:
--   1. Memastikan kolom updated_at pada maintenance_reports dan announcements
--      otomatis diperbarui saat data diubah (status laporan / edit pengumuman & agenda).
--   2. Memastikan kedua tabel terdaftar di publication supabase_realtime.

alter table public.announcements
  add column if not exists updated_at timestamptz not null default now();

update public.announcements
set updated_at = coalesce(published_at, now())
where updated_at is null;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists touch_maintenance_reports_updated_at on public.maintenance_reports;
create trigger touch_maintenance_reports_updated_at
  before update on public.maintenance_reports
  for each row
  execute function public.touch_updated_at();

drop trigger if exists touch_announcements_updated_at on public.announcements;
create trigger touch_announcements_updated_at
  before update on public.announcements
  for each row
  execute function public.touch_updated_at();

do $$
declare
  target_table text;
  realtime_tables text[] := array['announcements', 'maintenance_reports'];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;

  foreach target_table in array realtime_tables
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = target_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', target_table);
    end if;
  end loop;
end;
$$;
