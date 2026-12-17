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
  if new.room is null and new.floor is null then
    return new;
  end if;

  if new.property_id is null
    or coalesce(new.room, '') !~ '^[0-9]{1,9}$'
    or coalesce(new.floor, '') !~ '^[0-9]{1,9}$' then
    raise exception 'Nomor kamar dan lantai harus berupa angka.';
  end if;

  new.room := (new.room::integer)::text;
  new.floor := (new.floor::integer)::text;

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

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(new.property_id::text),
    pg_catalog.hashtext(new.floor || ':' || new.room)
  );

  if exists (
    select 1
    from public.resident_details resident
    where resident.property_id = new.property_id
      and resident.room::integer = new.room::integer
      and resident.floor::integer = new.floor::integer
      and resident.id is distinct from new.id
  ) then
    raise exception 'Kamar % lantai % sudah ditempati. Pilih kamar lain.', new.room, new.floor;
  end if;

  return new;
end;
$$;

drop trigger if exists validate_resident_room_assignment on public.resident_details;
create trigger validate_resident_room_assignment
  before insert on public.resident_details
  for each row execute function public.validate_resident_room_assignment();

drop trigger if exists validate_resident_room_assignment_update on public.resident_details;
create trigger validate_resident_room_assignment_update
  before update of property_id, room, floor on public.resident_details
  for each row execute function public.validate_resident_room_assignment();

-- Keep the earliest assignment and clear conflicting assignments without deleting residents.
update public.resident_details
set room = null, floor = null
where (room is null) <> (floor is null)
  or (
    room is not null
    and (room !~ '^[0-9]{1,9}$' or floor !~ '^[0-9]{1,9}$')
  );

with ranked_assignments as (
  select
    id,
    row_number() over (
      partition by property_id, floor::integer, room::integer
      order by created_at asc nulls last, id
    ) as assignment_rank
  from public.resident_details
  where property_id is not null
    and room is not null
    and floor is not null
)
update public.resident_details resident
set room = null, floor = null
from ranked_assignments assignment
where assignment.id = resident.id
  and assignment.assignment_rank > 1;

create unique index if not exists resident_details_one_resident_per_room_idx
  on public.resident_details (property_id, (floor::integer), (room::integer))
  where property_id is not null
    and floor ~ '^[0-9]{1,9}$'
    and room ~ '^[0-9]{1,9}$';
