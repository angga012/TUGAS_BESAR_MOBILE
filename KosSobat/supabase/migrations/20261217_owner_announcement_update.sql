alter table public.announcements
  add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.announcements
  alter column created_by set default auth.uid();

grant update (category, title, content, manager_note) on public.announcements to authenticated;
grant delete on public.announcements to authenticated;

drop policy if exists "Owners can update announcements in their property" on public.announcements;
create policy "Owners can update announcements in their property"
  on public.announcements for update to authenticated
  using (
    exists (
      select 1 from public.users
      where users.id = (select auth.uid()) and users.role = 'pemilik'
    )
    and (
      created_by = (select auth.uid())
      or property_id is null
      or exists (
        select 1 from public.properties
        where properties.id = announcements.property_id
          and properties.owner_id = (select auth.uid())
      )
    )
  )
  with check (
    exists (
      select 1 from public.users
      where users.id = (select auth.uid()) and users.role = 'pemilik'
    )
    and (
      created_by = (select auth.uid())
      or property_id is null
      or exists (
        select 1 from public.properties
        where properties.id = announcements.property_id
          and properties.owner_id = (select auth.uid())
      )
    )
  );

drop policy if exists "Owners can delete announcements in their property" on public.announcements;
create policy "Owners can delete announcements in their property"
  on public.announcements for delete to authenticated
  using (
    exists (
      select 1 from public.users
      where users.id = (select auth.uid()) and users.role = 'pemilik'
    )
    and (
      created_by = (select auth.uid())
      or property_id is null
      or exists (
        select 1 from public.properties
        where properties.id = announcements.property_id
          and properties.owner_id = (select auth.uid())
      )
    )
  );
