create or replace function public.prevent_resident_housing_metadata_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  account_role text;
  housing_changed boolean;
begin
  select coalesce(
    (select users.role from public.users users where users.id = new.id),
    (select profiles.role from public.profiles profiles where profiles.id = new.id),
    old.raw_user_meta_data ->> 'role'
  )
  into account_role;

  housing_changed := (
    old.raw_user_meta_data ->> 'boarding_house_name'
      is distinct from new.raw_user_meta_data ->> 'boarding_house_name'
    or old.raw_user_meta_data ->> 'room'
      is distinct from new.raw_user_meta_data ->> 'room'
    or old.raw_user_meta_data ->> 'floor'
      is distinct from new.raw_user_meta_data ->> 'floor'
  );

  if housing_changed and account_role is distinct from 'pemilik' then
    raise exception 'Informasi hunian hanya dapat diubah oleh pemilik kos.';
  end if;

  return new;
end;
$$;

drop trigger if exists prevent_resident_housing_metadata_update on auth.users;
create trigger prevent_resident_housing_metadata_update
  before update of raw_user_meta_data on auth.users
  for each row
  execute function public.prevent_resident_housing_metadata_update();
