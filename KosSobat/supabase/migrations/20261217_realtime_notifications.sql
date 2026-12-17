-- Migration: 20261217_realtime_notifications.sql
-- Tujuan: Mengaktifkan Supabase Realtime untuk seluruh tabel sumber notifikasi
-- (announcements, maintenance_reports, invoices, payment_confirmations, chat_messages)
-- agar notifikasi dan badge muncul langsung tanpa perlu refresh manual.

do $$
declare
  target_table text;
  realtime_tables text[] := array[
    'announcements',
    'maintenance_reports',
    'invoices',
    'payment_confirmations',
    'chat_messages'
  ];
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
