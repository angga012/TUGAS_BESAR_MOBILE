alter table public.invoices
  add column if not exists updated_at timestamptz;

update public.invoices
set updated_at = coalesce(created_at, now())
where updated_at is null;

alter table public.invoices
  alter column updated_at set default now(),
  alter column updated_at set not null;

create or replace function public.touch_invoice_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists touch_invoice_updated_at on public.invoices;
create trigger touch_invoice_updated_at
  before update on public.invoices
  for each row
  execute function public.touch_invoice_updated_at();

do $$
declare
  target_table text;
  realtime_tables text[] := array['invoices', 'payment_confirmations'];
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
