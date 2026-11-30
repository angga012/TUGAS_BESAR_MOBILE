-- Scope announcements to a property and add resident maintenance reports.
alter table public.announcements
  add column if not exists property_id uuid references public.properties(id) on delete cascade;

-- Hubungkan akun penghuni lama ke kos berdasarkan nama yang cocok dan unik.
with matched as (
  select u.id, min(p.id::text)::uuid as property_id
  from public.users u
  join public.properties p on lower(trim(p.name)) = lower(trim(u.boarding_house_name))
  where u.role = 'penghuni' and u.property_id is null
  group by u.id
  having count(p.id) = 1
)
update public.users u
set property_id = matched.property_id
from matched
where u.id = matched.id;

update public.profiles p
set property_id = u.property_id
from public.users u
where p.id = u.id
  and p.property_id is null
  and u.property_id is not null;

update public.resident_details rd
set property_id = u.property_id
from public.users u
where rd.id = u.id
  and rd.property_id is distinct from u.property_id
  and u.role = 'penghuni'
  and u.property_id is not null;
create table if not exists public.maintenance_reports (
  id uuid primary key default gen_random_uuid(),
  resident_id uuid not null references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 120),
  description text not null check (length(trim(description)) between 1 and 2000),
  status text not null default 'baru' check (status in ('baru', 'diproses', 'selesai')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists maintenance_reports_property_created_idx
  on public.maintenance_reports (property_id, created_at desc);
create index if not exists maintenance_reports_resident_created_idx
  on public.maintenance_reports (resident_id, created_at desc);

alter table public.maintenance_reports enable row level security;
grant select, insert, update on public.maintenance_reports to authenticated;

drop policy if exists "Residents can read their own maintenance reports" on public.maintenance_reports;
create policy "Residents can read their own maintenance reports"
  on public.maintenance_reports for select to authenticated
  using (resident_id = (select auth.uid()));

drop policy if exists "Owners can read maintenance reports for their property" on public.maintenance_reports;
create policy "Owners can read maintenance reports for their property"
  on public.maintenance_reports for select to authenticated
  using (
    exists (
      select 1 from public.properties
      where properties.id = maintenance_reports.property_id
        and properties.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Residents can submit reports for their property" on public.maintenance_reports;
create policy "Residents can submit reports for their property"
  on public.maintenance_reports for insert to authenticated
  with check (
    resident_id = (select auth.uid())
    and exists (
      select 1 from public.users
      where users.id = (select auth.uid())
        and users.role = 'penghuni'
        and users.property_id = maintenance_reports.property_id
    )
  );

drop policy if exists "Owners can update maintenance reports for their property" on public.maintenance_reports;
create policy "Owners can update maintenance reports for their property"
  on public.maintenance_reports for update to authenticated
  using (
    exists (
      select 1 from public.properties
      where properties.id = maintenance_reports.property_id
        and properties.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.properties
      where properties.id = maintenance_reports.property_id
        and properties.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Authenticated users can read announcements" on public.announcements;
create policy "Authenticated users can read announcements"
  on public.announcements for select to authenticated
  using (
    property_id is null
    or exists (
      select 1 from public.users
      where users.id = (select auth.uid())
        and users.property_id = announcements.property_id
    )
    or exists (
      select 1 from public.properties
      where properties.id = announcements.property_id
        and properties.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can publish announcements" on public.announcements;
create policy "Owners can publish announcements"
  on public.announcements for insert to authenticated
  with check (
    property_id is not null
    and exists (
      select 1 from public.properties
      where properties.id = announcements.property_id
        and properties.owner_id = (select auth.uid())
    )
    and exists (
      select 1 from public.users
      where users.id = (select auth.uid()) and users.role = 'pemilik'
    )
  );
