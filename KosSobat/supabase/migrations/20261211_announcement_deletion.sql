alter table public.announcements
  add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.announcements
  alter column created_by set default auth.uid();

grant delete on public.announcements to authenticated;

drop policy if exists "Residents can publish announcements to their property" on public.announcements;
create policy "Residents can publish announcements to their property"
  on public.announcements for insert to authenticated
  with check (
    property_id is not null
    and exists (
      select 1 from public.users
      where users.id = (select auth.uid())
        and users.role = 'penghuni'
        and users.property_id = announcements.property_id
    )
  );

drop policy if exists "Owners can delete announcements in their property" on public.announcements;
create policy "Owners can delete announcements in their property"
  on public.announcements for delete to authenticated
  using (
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

drop policy if exists "Residents can delete their own announcements" on public.announcements;
create policy "Residents can delete their own announcements"
  on public.announcements for delete to authenticated
  using (
    created_by = (select auth.uid())
    and property_id is not null
    and exists (
      select 1 from public.users
      where users.id = (select auth.uid())
        and users.role = 'penghuni'
        and users.property_id = announcements.property_id
    )
  );
