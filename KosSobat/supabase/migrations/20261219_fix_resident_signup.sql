-- Perbaikan pendaftaran penghuni ("Database error saving new user").
-- Penyebab umum:
--   1. Trigger handle_new_user masih versi lama yang memanggil normalize_kos_name
--      padahal fungsi itu sudah dihapus oleh migration rollback.
--   2. Nama kos dikosongkan / tidak cocok sehingga properti tidak ditemukan.
--   3. Kamar + lantai sudah ditempati atau di luar kapasitas properti.
--   4. Data kamar lama yang bukan angka membuat validasi kamar gagal saat cast.
--
-- Migration ini:
--   - Memulihkan normalize_kos_name.
--   - Menyelaraskan handle_new_user dengan versi terbaru (fallback ke properti utama).
--   - Membuat validasi kamar aman terhadap data lama non-angka.
--   - Menyediakan RPC preflight agar aplikasi bisa menampilkan alasan penolakan
--     yang jelas sebelum memanggil auth.signUp (Supabase menyamarkan error trigger
--     menjadi pesan generik "Database error saving new user").

create or replace function public.normalize_kos_name(input_text text)
returns text
language sql
immutable
as $$
  select regexp_replace(lower(trim(coalesce(input_text, ''))), '\s+', ' ', 'g');
$$;

-- Pekerjaan penghuni boleh berupa teks bebas. Constraint lama
-- users_activity_status_check (mis. hanya menerima 'mahasiswa'/'karyawan')
-- membuat signup gagal dengan "Database error saving new user".
do $$
declare
  constraint_record record;
begin
  for constraint_record in
    select conname
    from pg_constraint
    where conrelid = 'public.users'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%activity_status%'
  loop
    execute format('alter table public.users drop constraint %I', constraint_record.conname);
  end loop;
end;
$$;

create or replace function public.validate_resident_room_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  property_room_count integer;
  property_floor_count integer;
  normalized_room text;
  normalized_floor text;
begin
  if new.room is null and new.floor is null then
    return new;
  end if;

  normalized_room := trim(coalesce(new.room, ''));
  normalized_floor := trim(coalesce(new.floor, ''));

  if new.property_id is null
    or normalized_room !~ '^[0-9]{1,9}$'
    or normalized_floor !~ '^[0-9]{1,9}$' then
    raise exception 'Nomor kamar dan lantai harus berupa angka.';
  end if;

  new.room := (normalized_room::integer)::text;
  new.floor := (normalized_floor::integer)::text;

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
      and resident.id is distinct from new.id
      and (case when trim(coalesce(resident.room, '')) ~ '^[0-9]{1,9}$'
            then trim(resident.room)::integer end) = new.room::integer
      and (case when trim(coalesce(resident.floor, '')) ~ '^[0-9]{1,9}$'
            then trim(resident.floor)::integer end) = new.floor::integer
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

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_property_id uuid;
  matched_property_name text;
  requested_boarding_house text;
  room_data jsonb;
  property_match_count integer;
  property_room_count integer;
  property_floor_count integer;
  normalized_room text;
  normalized_floor text;
begin
  if new.raw_user_meta_data ->> 'role' = 'pemilik'
    or (
      lower(new.email) = 'pemilik@kossobat.com'
      and not exists (select 1 from public.users where role = 'pemilik')
    ) then
    if exists (select 1 from public.users where role = 'pemilik') then
      raise exception 'Pendaftaran pemilik dinonaktifkan. Aplikasi hanya menggunakan 1 akun pemilik yang sudah ditentukan.';
    end if;

    select id, name
    into new_property_id, matched_property_name
    from public.properties
    order by created_at asc
    limit 1;

    if new_property_id is not null then
      update public.properties
      set owner_id = new.id
      where id = new_property_id;
    else
      insert into public.properties (owner_id, name, address, type, room_count, floor_count)
      values (
        new.id,
        coalesce(new.raw_user_meta_data ->> 'boarding_house_name', 'KosSobat'),
        coalesce(new.raw_user_meta_data ->> 'property_address', ''),
        coalesce(new.raw_user_meta_data ->> 'property_type', 'campur'),
        coalesce(nullif(new.raw_user_meta_data ->> 'room_count', '')::integer, nullif(jsonb_array_length(coalesce(new.raw_user_meta_data -> 'rooms', '[]'::jsonb)), 0), 20),
        coalesce(nullif(new.raw_user_meta_data ->> 'floor_count', '')::integer, nullif((select count(distinct room.value ->> 'floor') from jsonb_array_elements(coalesce(new.raw_user_meta_data -> 'rooms', '[]'::jsonb)) as room(value)), 0), 2)
      )
      returning id, name into new_property_id, matched_property_name;

      for room_data in
        select value from jsonb_array_elements(coalesce(new.raw_user_meta_data -> 'rooms', '[]'::jsonb))
      loop
        insert into public.property_rooms (property_id, number, floor)
        values (new_property_id, room_data ->> 'number', room_data ->> 'floor');
      end loop;
    end if;

    update public.users
    set property_id = new_property_id,
        boarding_house_name = matched_property_name
    where role = 'penghuni' and property_id is null;

    update public.profiles
    set property_id = new_property_id,
        boarding_house_name = matched_property_name
    where role = 'penghuni' and property_id is null;

    insert into public.resident_details (
      id, property_id, full_name, email, phone, origin_address, room, floor,
      activity_status, institution, created_at
    )
    select
      u.id,
      new_property_id,
      u.full_name,
      a.email,
      u.phone,
      coalesce(u.origin_address, a.raw_user_meta_data ->> 'origin_address'),
      u.room,
      u.floor,
      u.activity_status,
      coalesce(u.institution, a.raw_user_meta_data ->> 'institution'),
      u.created_at
    from public.users u
    join auth.users a on a.id = u.id
    where u.role = 'penghuni'
    on conflict (id) do update set
      property_id = excluded.property_id;
  elsif coalesce(new.raw_user_meta_data ->> 'role', 'penghuni') = 'penghuni' then
    if trim(coalesce(new.raw_user_meta_data ->> 'origin_address', '')) = '' then
      raise exception 'Alamat asal wajib diisi.';
    end if;
    if trim(coalesce(new.raw_user_meta_data ->> 'activity_status', '')) = '' then
      raise exception 'Pekerjaan wajib diisi.';
    end if;

    requested_boarding_house := nullif(trim(coalesce(new.raw_user_meta_data ->> 'boarding_house_name', '')), '');
    if requested_boarding_house is not null then
      select count(*), (array_agg(id))[1], (array_agg(name))[1]
      into property_match_count, new_property_id, matched_property_name
      from public.properties
      where public.normalize_kos_name(name) = public.normalize_kos_name(requested_boarding_house);
    else
      property_match_count := 0;
    end if;

    if new_property_id is null then
      select id, name
      into new_property_id, matched_property_name
      from public.properties
      order by created_at asc
      limit 1;
    end if;

    if new_property_id is null then
      raise exception 'Properti kos belum tersedia pada akun pemilik.';
    end if;

    normalized_room := trim(coalesce(new.raw_user_meta_data ->> 'room', ''));
    normalized_floor := trim(coalesce(new.raw_user_meta_data ->> 'floor', ''));
    if normalized_room !~ '^[0-9]{1,9}$'
      or normalized_floor !~ '^[0-9]{1,9}$' then
      raise exception 'Nomor kamar dan lantai harus berupa angka.';
    end if;

    select room_count, floor_count
    into property_room_count, property_floor_count
    from public.properties where id = new_property_id;

    if normalized_room::integer < 1
      or normalized_room::integer > property_room_count then
      raise exception 'Nomor kamar harus berada dalam rentang jumlah kamar yang didaftarkan pemilik.';
    end if;
    if normalized_floor::integer < 1
      or normalized_floor::integer > property_floor_count then
      raise exception 'Nomor lantai harus berada dalam rentang lantai yang didaftarkan pemilik.';
    end if;
  end if;

  insert into public.profiles (id, role, name, phone, room, floor, boarding_house_name)
  values (
    new.id,
    case
      when new.raw_user_meta_data ->> 'role' = 'pemilik' or lower(new.email) = 'pemilik@kossobat.com' then 'pemilik'
      else coalesce(new.raw_user_meta_data ->> 'role', 'penghuni')
    end,
    coalesce(
      new.raw_user_meta_data ->> 'name',
      case when lower(new.email) = 'pemilik@kossobat.com' then 'Pemilik Kos' else split_part(new.email, '@', 1) end
    ),
    new.raw_user_meta_data ->> 'phone',
    new.raw_user_meta_data ->> 'room',
    new.raw_user_meta_data ->> 'floor',
    coalesce(matched_property_name, new.raw_user_meta_data ->> 'boarding_house_name')
  )
  on conflict (id) do nothing;
  if new_property_id is not null then
    update public.profiles set property_id = new_property_id where id = new.id;
  end if;

  insert into public.users (
    id, email, full_name, origin_address, phone, role, activity_status, institution,
    room, floor, boarding_house_name, property_id
  ) values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data ->> 'name',
      case when lower(new.email) = 'pemilik@kossobat.com' then 'Pemilik Kos' else split_part(new.email, '@', 1) end
    ),
    new.raw_user_meta_data ->> 'origin_address',
    new.raw_user_meta_data ->> 'phone',
    case
      when new.raw_user_meta_data ->> 'role' = 'pemilik' or lower(new.email) = 'pemilik@kossobat.com' then 'pemilik'
      else coalesce(new.raw_user_meta_data ->> 'role', 'penghuni')
    end,
    nullif(trim(new.raw_user_meta_data ->> 'activity_status'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'institution'), ''),
    new.raw_user_meta_data ->> 'room',
    new.raw_user_meta_data ->> 'floor',
    coalesce(matched_property_name, new.raw_user_meta_data ->> 'boarding_house_name'),
    new_property_id
  )
  on conflict (id) do nothing;

  if coalesce(new.raw_user_meta_data ->> 'role', 'penghuni') = 'penghuni'
    and lower(new.email) <> 'pemilik@kossobat.com' then
    insert into public.resident_details (
      id, property_id, full_name, email, phone, origin_address, room, floor,
      activity_status, institution
    ) values (
      new.id,
      new_property_id,
      coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
      new.email,
      new.raw_user_meta_data ->> 'phone',
      new.raw_user_meta_data ->> 'origin_address',
      new.raw_user_meta_data ->> 'room',
      new.raw_user_meta_data ->> 'floor',
      nullif(trim(new.raw_user_meta_data ->> 'activity_status'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'institution'), '')
    )
    on conflict (id) do update set
      property_id = excluded.property_id,
      full_name = excluded.full_name,
      email = excluded.email,
      phone = excluded.phone,
      origin_address = excluded.origin_address,
      room = excluded.room,
      floor = excluded.floor,
      activity_status = excluded.activity_status,
      institution = excluded.institution;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Preflight untuk aplikasi: mengembalikan alasan penolakan pendaftaran tanpa
-- membocorkan error trigger Supabase yang disamarkan menjadi pesan generik.
create or replace function public.check_resident_room_availability(
  p_boarding_house_name text default null,
  p_room text default null,
  p_floor text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_property_id uuid;
  requested_name text;
  normalized_room text;
  normalized_floor text;
  property_room_count integer;
  property_floor_count integer;
  occupied boolean;
begin
  requested_name := nullif(trim(coalesce(p_boarding_house_name, '')), '');
  if requested_name is not null then
    select p.id
    into target_property_id
    from public.properties p
    where public.normalize_kos_name(p.name) = public.normalize_kos_name(requested_name)
    order by p.created_at asc
    limit 1;
  end if;

  if target_property_id is null then
    select p.id
    into target_property_id
    from public.properties p
    order by p.created_at asc
    limit 1;
  end if;

  if target_property_id is null then
    return jsonb_build_object('available', false, 'message', 'Properti kos belum tersedia pada akun pemilik.');
  end if;

  normalized_room := trim(coalesce(p_room, ''));
  normalized_floor := trim(coalesce(p_floor, ''));

  if normalized_room !~ '^[0-9]{1,9}$' or normalized_floor !~ '^[0-9]{1,9}$' then
    return jsonb_build_object('available', false, 'message', 'Nomor kamar dan lantai harus berupa angka.');
  end if;

  select p.room_count, p.floor_count
  into property_room_count, property_floor_count
  from public.properties p
  where p.id = target_property_id;

  if normalized_room::integer < 1 or normalized_room::integer > property_room_count then
    return jsonb_build_object(
      'available', false,
      'message', 'Nomor kamar harus berada dalam rentang jumlah kamar yang didaftarkan pemilik.'
    );
  end if;
  if normalized_floor::integer < 1 or normalized_floor::integer > property_floor_count then
    return jsonb_build_object(
      'available', false,
      'message', 'Nomor lantai harus berada dalam rentang lantai yang didaftarkan pemilik.'
    );
  end if;

  select exists (
    select 1
    from public.resident_details resident
    where resident.property_id = target_property_id
      and (case when trim(coalesce(resident.room, '')) ~ '^[0-9]{1,9}$'
            then trim(resident.room)::integer end) = normalized_room::integer
      and (case when trim(coalesce(resident.floor, '')) ~ '^[0-9]{1,9}$'
            then trim(resident.floor)::integer end) = normalized_floor::integer
  ) into occupied;

  if occupied then
    return jsonb_build_object(
      'available', false,
      'message', format(
        'Kamar %s lantai %s sudah ditempati. Pilih kamar lain.',
        normalized_room::integer,
        normalized_floor::integer
      )
    );
  end if;

  return jsonb_build_object('available', true, 'message', null);
exception when others then
  return jsonb_build_object('available', false, 'message', sqlerrm);
end;
$$;

revoke all on function public.check_resident_room_availability(text, text, text) from public;
grant execute on function public.check_resident_room_availability(text, text, text) to anon, authenticated;
