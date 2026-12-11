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
