grant update (name, phone) on public.profiles to authenticated;

drop policy if exists "Owners can update their own contact profile" on public.profiles;
create policy "Owners can update their own contact profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) and role = 'pemilik')
  with check (id = (select auth.uid()) and role = 'pemilik');
