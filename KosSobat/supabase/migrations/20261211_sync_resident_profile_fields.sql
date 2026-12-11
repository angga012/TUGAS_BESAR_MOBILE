create or replace function public.sync_resident_personal_fields_from_auth()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  account_role text;
  personal_fields_changed boolean;
begin
  select coalesce(
    (select users.role from public.users users where users.id = new.id),
    (select profiles.role from public.profiles profiles where profiles.id = new.id),
    old.raw_user_meta_data ->> 'role'
  )
  into account_role;

  if account_role is distinct from 'penghuni' then
    return new;
  end if;

  personal_fields_changed := (
    old.raw_user_meta_data ->> 'origin_address'
      is distinct from new.raw_user_meta_data ->> 'origin_address'
    or old.raw_user_meta_data ->> 'activity_status'
      is distinct from new.raw_user_meta_data ->> 'activity_status'
    or old.raw_user_meta_data ->> 'institution'
      is distinct from new.raw_user_meta_data ->> 'institution'
  );

  if not personal_fields_changed then
    return new;
  end if;

  update public.users
  set origin_address = nullif(trim(new.raw_user_meta_data ->> 'origin_address'), ''),
      activity_status = nullif(trim(new.raw_user_meta_data ->> 'activity_status'), ''),
      institution = nullif(trim(new.raw_user_meta_data ->> 'institution'), '')
  where id = new.id;

  update public.resident_details
  set origin_address = nullif(trim(new.raw_user_meta_data ->> 'origin_address'), ''),
      activity_status = nullif(trim(new.raw_user_meta_data ->> 'activity_status'), ''),
      institution = nullif(trim(new.raw_user_meta_data ->> 'institution'), '')
  where id = new.id;

  return new;
end;
$$;

drop trigger if exists sync_resident_personal_fields_from_auth on auth.users;
create trigger sync_resident_personal_fields_from_auth
  after update of raw_user_meta_data on auth.users
  for each row
  execute function public.sync_resident_personal_fields_from_auth();
