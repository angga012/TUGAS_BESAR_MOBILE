alter table public.announcements
  add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.announcements
  alter column created_by set default auth.uid();

grant update (category, title, content, manager_note) on public.announcements to authenticated;

drop policy if exists "Owners can update announcements in their property" on public.announcements;
create policy "Owners can update announcements in their property"
  on public.announcements for update to authenticated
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
  )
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
