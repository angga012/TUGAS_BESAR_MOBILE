alter table public.users
  add column if not exists origin_address text;

update public.users u
set origin_address = coalesce(rd.origin_address, a.raw_user_meta_data ->> 'origin_address', u.origin_address),
    institution = coalesce(u.institution, rd.institution, a.raw_user_meta_data ->> 'institution')
from auth.users a
left join public.resident_details rd on rd.id = a.id
where u.id = a.id
  and u.role = 'penghuni'
  and (u.origin_address is null or u.institution is null);

create or replace function public.sync_resident_directory_details()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.users
  set origin_address = new.origin_address,
      institution = new.institution
  where id = new.id and role = 'penghuni';
  return new;
end;
$$;

drop trigger if exists sync_resident_directory_details on public.resident_details;
create trigger sync_resident_directory_details
  after insert or update on public.resident_details
  for each row execute function public.sync_resident_directory_details();

revoke select (origin_address, institution) on public.users from anon;
grant select (origin_address, institution) on public.users to authenticated;
