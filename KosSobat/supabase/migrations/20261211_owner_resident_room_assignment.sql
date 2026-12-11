grant update (room, floor) on public.resident_details to authenticated;

drop policy if exists "Owners can update resident room assignments" on public.resident_details;
create policy "Owners can update resident room assignments"
  on public.resident_details for update to authenticated
  using (
    exists (
      select 1 from public.properties
      where properties.id = resident_details.property_id
        and properties.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.properties
      where properties.id = resident_details.property_id
        and properties.owner_id = (select auth.uid())
    )
  );

create or replace function public.validate_resident_room_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  property_room_count integer;
  property_floor_count integer;
begin
  if new.room is not distinct from old.room and new.floor is not distinct from old.floor then
    return new;
  end if;

  if coalesce(new.room, '') !~ '^[0-9]{1,9}$'
    or coalesce(new.floor, '') !~ '^[0-9]{1,9}$' then
    raise exception 'Nomor kamar dan lantai harus berupa angka.';
  end if;

  select room_count, floor_count
  into property_room_count, property_floor_count
  from public.properties
  where id = new.property_id;

  if not found then
    raise exception 'Properti penghuni tidak ditemukan.';
  end if;
  if new.room::integer < 1 or new.room::integer > property_room_count then
    raise exception 'Nomor kamar harus berada dalam rentang jumlah kamar yang didaftarkan pemilik.';
  end if;
  if new.floor::integer < 1 or new.floor::integer > property_floor_count then
    raise exception 'Nomor lantai harus berada dalam rentang lantai yang didaftarkan pemilik.';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_resident_room_assignment on public.resident_details;
create trigger validate_resident_room_assignment
  before update of room, floor on public.resident_details
  for each row execute function public.validate_resident_room_assignment();

create or replace function public.sync_resident_directory_details()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.users
  set origin_address = new.origin_address,
      institution = new.institution,
      room = new.room,
      floor = new.floor
  where id = new.id and role = 'penghuni';

  update public.profiles
  set room = new.room,
      floor = new.floor
  where id = new.id and role = 'penghuni';

  return new;
end;
$$;

drop trigger if exists sync_resident_directory_details on public.resident_details;
create trigger sync_resident_directory_details
  after insert or update on public.resident_details
  for each row execute function public.sync_resident_directory_details();
