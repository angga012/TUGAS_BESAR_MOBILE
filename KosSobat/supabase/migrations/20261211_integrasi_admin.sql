-- Migration: 20261211_integrasi_admin.sql
-- Tujuan:
--   1. Sinkronisasi edit profil hunian penghuni (auth.users -> profiles, users, resident_details)
--   2. Sinkronisasi status tagihan ('unpaid' -> 'pending') saat konfirmasi bayar & cegah duplikasi
--   3. Normalisasi nama kos saat registrasi & edit profil (trim + lower + hapus spasi ganda)
-- Catatan: Idempotent (aman dijalankan berulang), tidak melonggarkan RLS.

-- ============================================================================
-- TUGAS 3: Fungsi normalisasi nama kos & pembaruan handle_new_user()
-- ============================================================================
create or replace function public.normalize_kos_name(input_text text)
returns text
language sql
immutable
as $$
  select regexp_replace(lower(trim(coalesce(input_text, ''))), '\s+', ' ', 'g');
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_property_id uuid;
  room_data jsonb;
  property_match_count integer;
  property_room_count integer;
  property_floor_count integer;
begin
  if new.raw_user_meta_data ->> 'role' = 'pemilik' then
    insert into public.properties (owner_id, name, address, type, room_count, floor_count)
    values (
      new.id,
      coalesce(new.raw_user_meta_data ->> 'boarding_house_name', 'Properti Baru'),
      coalesce(new.raw_user_meta_data ->> 'property_address', ''),
      coalesce(new.raw_user_meta_data ->> 'property_type', 'campur'),
      coalesce(nullif(new.raw_user_meta_data ->> 'room_count', '')::integer, jsonb_array_length(coalesce(new.raw_user_meta_data -> 'rooms', '[]'::jsonb))),
      coalesce(nullif(new.raw_user_meta_data ->> 'floor_count', '')::integer, (select count(distinct room.value ->> 'floor') from jsonb_array_elements(coalesce(new.raw_user_meta_data -> 'rooms', '[]'::jsonb)) as room(value)))
    )
    returning id into new_property_id;

    for room_data in
      select value from jsonb_array_elements(coalesce(new.raw_user_meta_data -> 'rooms', '[]'::jsonb))
    loop
      insert into public.property_rooms (property_id, number, floor)
      values (new_property_id, room_data ->> 'number', room_data ->> 'floor');
    end loop;
  elsif new.raw_user_meta_data ->> 'role' = 'penghuni' then
    if trim(coalesce(new.raw_user_meta_data ->> 'origin_address', '')) = '' then
      raise exception 'Alamat asal wajib diisi.';
    end if;
    if coalesce(new.raw_user_meta_data ->> 'activity_status', '') not in ('mahasiswa', 'karyawan')
      or trim(coalesce(new.raw_user_meta_data ->> 'institution', '')) = '' then
      raise exception 'Status dan kampus atau tempat kerja wajib diisi.';
    end if;

    select count(*), (array_agg(id))[1]
    into property_match_count, new_property_id
    from public.properties
    where public.normalize_kos_name(name) = public.normalize_kos_name(new.raw_user_meta_data ->> 'boarding_house_name');

    if property_match_count = 0 then
      raise exception 'Nama kos tidak ditemukan. Gunakan nama kos yang sudah didaftarkan pemilik.';
    elsif property_match_count > 1 then
      raise exception 'Nama kos digunakan lebih dari satu properti. Hubungi pemilik untuk memastikan nama kos.';
    end if;

    if coalesce(new.raw_user_meta_data ->> 'room', '') !~ '^[0-9]+$'
      or coalesce(new.raw_user_meta_data ->> 'floor', '') !~ '^[0-9]+$' then
      raise exception 'Nomor kamar dan lantai harus berupa angka.';
    end if;

    select room_count, floor_count
    into property_room_count, property_floor_count
    from public.properties where id = new_property_id;

    if (new.raw_user_meta_data ->> 'room')::integer < 1
      or (new.raw_user_meta_data ->> 'room')::integer > property_room_count then
      raise exception 'Nomor kamar harus berada dalam rentang jumlah kamar yang didaftarkan pemilik.';
    end if;
    if (new.raw_user_meta_data ->> 'floor')::integer < 1
      or (new.raw_user_meta_data ->> 'floor')::integer > property_floor_count then
      raise exception 'Nomor lantai harus berada dalam rentang lantai yang didaftarkan pemilik.';
    end if;
  end if;

  insert into public.profiles (id, role, name, phone, room, floor, boarding_house_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'role', 'penghuni'),
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'phone',
    new.raw_user_meta_data ->> 'room',
    new.raw_user_meta_data ->> 'floor',
    new.raw_user_meta_data ->> 'boarding_house_name'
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
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'origin_address',
    new.raw_user_meta_data ->> 'phone',
    coalesce(new.raw_user_meta_data ->> 'role', 'penghuni'),
    new.raw_user_meta_data ->> 'activity_status',
    new.raw_user_meta_data ->> 'institution',
    new.raw_user_meta_data ->> 'room',
    new.raw_user_meta_data ->> 'floor',
    new.raw_user_meta_data ->> 'boarding_house_name',
    new_property_id
  )
  on conflict (id) do nothing;

  if new.raw_user_meta_data ->> 'role' = 'penghuni' then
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
      new.raw_user_meta_data ->> 'activity_status',
      new.raw_user_meta_data ->> 'institution'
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

-- ============================================================================
-- TUGAS 1: Sinkronisasi edit profil hunian penghuni (auth.users -> tabel admin)
-- ============================================================================
create or replace function public.handle_user_metadata_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_old_kos text;
  v_new_kos text;
  v_old_room text;
  v_new_room text;
  v_old_floor text;
  v_new_floor text;
  v_old_name text;
  v_new_name text;
  v_old_phone text;
  v_new_phone text;
  v_housing_changed boolean;
  v_contact_changed boolean;
  v_match_count integer;
  v_property_id uuid;
  v_room_count integer;
  v_floor_count integer;
begin
  select coalesce(
    nullif(new.raw_user_meta_data ->> 'role', ''),
    (select u.role from public.users u where u.id = new.id),
    ''
  ) into v_role;

  if v_role <> 'penghuni' then
    return new;
  end if;

  v_old_kos := old.raw_user_meta_data ->> 'boarding_house_name';
  v_new_kos := new.raw_user_meta_data ->> 'boarding_house_name';
  v_old_room := old.raw_user_meta_data ->> 'room';
  v_new_room := new.raw_user_meta_data ->> 'room';
  v_old_floor := old.raw_user_meta_data ->> 'floor';
  v_new_floor := new.raw_user_meta_data ->> 'floor';
  v_old_name := old.raw_user_meta_data ->> 'name';
  v_new_name := new.raw_user_meta_data ->> 'name';
  v_old_phone := old.raw_user_meta_data ->> 'phone';
  v_new_phone := new.raw_user_meta_data ->> 'phone';

  v_housing_changed := (
    v_old_kos is distinct from v_new_kos
    or v_old_room is distinct from v_new_room
    or v_old_floor is distinct from v_new_floor
  );
  v_contact_changed := (
    v_old_name is distinct from v_new_name
    or v_old_phone is distinct from v_new_phone
  );

  if not v_housing_changed and not v_contact_changed then
    return new;
  end if;

  if v_housing_changed then
    select count(*), (array_agg(id))[1]
    into v_match_count, v_property_id
    from public.properties
    where public.normalize_kos_name(name) = public.normalize_kos_name(v_new_kos);

    if v_match_count = 0 then
      raise exception 'Nama kos tidak ditemukan. Gunakan nama kos yang sudah didaftarkan pemilik.';
    elsif v_match_count > 1 then
      raise exception 'Nama kos digunakan lebih dari satu properti. Hubungi pemilik untuk memastikan nama kos.';
    end if;

    if coalesce(v_new_room, '') !~ '^[0-9]+$'
      or coalesce(v_new_floor, '') !~ '^[0-9]+$' then
      raise exception 'Nomor kamar dan lantai harus berupa angka.';
    end if;

    select room_count, floor_count
    into v_room_count, v_floor_count
    from public.properties
    where id = v_property_id;

    if v_new_room::integer < 1 or v_new_room::integer > v_room_count then
      raise exception 'Nomor kamar harus berada dalam rentang jumlah kamar yang didaftarkan pemilik.';
    end if;
    if v_new_floor::integer < 1 or v_new_floor::integer > v_floor_count then
      raise exception 'Nomor lantai harus berada dalam rentang lantai yang didaftarkan pemilik.';
    end if;

    update public.profiles
    set boarding_house_name = trim(v_new_kos),
        room = v_new_room,
        floor = v_new_floor,
        property_id = v_property_id,
        name = coalesce(nullif(trim(v_new_name), ''), name),
        phone = coalesce(nullif(trim(v_new_phone), ''), phone)
    where id = new.id;

    update public.users
    set boarding_house_name = trim(v_new_kos),
        room = v_new_room,
        floor = v_new_floor,
        property_id = v_property_id,
        full_name = coalesce(nullif(trim(v_new_name), ''), full_name),
        phone = coalesce(nullif(trim(v_new_phone), ''), phone)
    where id = new.id;

    insert into public.resident_details (
      id, property_id, full_name, email, phone, origin_address, room, floor,
      activity_status, institution
    )
    select
      u.id,
      v_property_id,
      u.full_name,
      u.email,
      u.phone,
      u.origin_address,
      v_new_room,
      v_new_floor,
      u.activity_status,
      u.institution
    from public.users u
    where u.id = new.id
    on conflict (id) do update set
      property_id = excluded.property_id,
      full_name = excluded.full_name,
      phone = excluded.phone,
      room = excluded.room,
      floor = excluded.floor;
  elsif v_contact_changed then
    update public.profiles
    set name = coalesce(nullif(trim(v_new_name), ''), name),
        phone = coalesce(nullif(trim(v_new_phone), ''), phone)
    where id = new.id;

    update public.users
    set full_name = coalesce(nullif(trim(v_new_name), ''), full_name),
        phone = coalesce(nullif(trim(v_new_phone), ''), phone)
    where id = new.id;

    update public.resident_details
    set full_name = coalesce(nullif(trim(v_new_name), ''), full_name),
        phone = coalesce(nullif(trim(v_new_phone), ''), phone)
    where id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_metadata_updated on auth.users;
create trigger on_auth_user_metadata_updated
  after update of raw_user_meta_data on auth.users
  for each row
  execute function public.handle_user_metadata_update();

-- Backfill satu kali: samakan data hunian penghuni yang valid jika metadata berbeda
do $$
declare
  rec record;
  v_match_count integer;
  v_property_id uuid;
  v_room_count integer;
  v_floor_count integer;
  v_meta_kos text;
  v_meta_room text;
  v_meta_floor text;
  v_meta_name text;
  v_meta_phone text;
begin
  for rec in
    select
      au.id,
      au.raw_user_meta_data,
      u.full_name,
      u.email,
      u.phone,
      u.origin_address,
      u.activity_status,
      u.institution,
      u.boarding_house_name as user_kos,
      u.room as user_room,
      u.floor as user_floor,
      u.property_id as user_property_id,
      p.property_id as profile_property_id,
      rd.id as rd_id,
      rd.room as rd_room,
      rd.floor as rd_floor,
      rd.property_id as rd_property_id
    from auth.users au
    join public.users u on u.id = au.id
    left join public.profiles p on p.id = au.id
    left join public.resident_details rd on rd.id = au.id
    where u.role = 'penghuni'
  loop
    v_meta_kos := coalesce(rec.raw_user_meta_data ->> 'boarding_house_name', rec.user_kos);
    v_meta_room := coalesce(rec.raw_user_meta_data ->> 'room', rec.user_room);
    v_meta_floor := coalesce(rec.raw_user_meta_data ->> 'floor', rec.user_floor);
    v_meta_name := coalesce(nullif(trim(rec.raw_user_meta_data ->> 'name'), ''), rec.full_name);
    v_meta_phone := coalesce(nullif(trim(rec.raw_user_meta_data ->> 'phone'), ''), rec.phone);

    if v_meta_kos is not distinct from rec.user_kos
      and v_meta_room is not distinct from rec.rd_room
      and v_meta_floor is not distinct from rec.rd_floor
      and rec.rd_id is not null
      and rec.user_property_id is not null
      and rec.profile_property_id is not distinct from rec.user_property_id
      and rec.rd_property_id is not distinct from rec.user_property_id then
      continue;
    end if;

    select count(*), (array_agg(id))[1]
    into v_match_count, v_property_id
    from public.properties
    where public.normalize_kos_name(name) = public.normalize_kos_name(v_meta_kos);

    if v_match_count <> 1 then
      raise notice 'Backfill dilewati untuk user %: nama kos "%" cocok dengan % properti.', rec.id, coalesce(v_meta_kos, ''), v_match_count;
      continue;
    end if;

    if coalesce(v_meta_room, '') !~ '^[0-9]+$' or coalesce(v_meta_floor, '') !~ '^[0-9]+$' then
      raise notice 'Backfill dilewati untuk user %: kamar (%) atau lantai (%) bukan angka.', rec.id, v_meta_room, v_meta_floor;
      continue;
    end if;

    select room_count, floor_count
    into v_room_count, v_floor_count
    from public.properties
    where id = v_property_id;

    if v_meta_room::integer < 1 or v_meta_room::integer > v_room_count
      or v_meta_floor::integer < 1 or v_meta_floor::integer > v_floor_count then
      raise notice 'Backfill dilewati untuk user %: kamar/lantai di luar rentang properti.', rec.id;
      continue;
    end if;

    update public.profiles
    set boarding_house_name = trim(v_meta_kos),
        room = v_meta_room,
        floor = v_meta_floor,
        property_id = v_property_id,
        name = v_meta_name,
        phone = v_meta_phone
    where id = rec.id;

    update public.users
    set boarding_house_name = trim(v_meta_kos),
        room = v_meta_room,
        floor = v_meta_floor,
        property_id = v_property_id,
        full_name = v_meta_name,
        phone = v_meta_phone
    where id = rec.id;

    insert into public.resident_details (
      id, property_id, full_name, email, phone, origin_address, room, floor,
      activity_status, institution
    ) values (
      rec.id, v_property_id, v_meta_name, rec.email, v_meta_phone,
      rec.origin_address, v_meta_room, v_meta_floor, rec.activity_status, rec.institution
    )
    on conflict (id) do update set
      property_id = excluded.property_id,
      full_name = excluded.full_name,
      phone = excluded.phone,
      room = excluded.room,
      floor = excluded.floor;
  end loop;
end;
$$;

-- ============================================================================
-- TUGAS 2: Sinkronisasi status tagihan ('unpaid' -> 'pending') & cegah duplikat
-- ============================================================================
create unique index if not exists payment_confirmations_invoice_resident_uidx
  on public.payment_confirmations (invoice_id, resident_id);

create or replace function public.handle_payment_confirmation_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.invoices
  set status = 'pending'
  where id = new.invoice_id
    and resident_id = new.resident_id
    and status = 'unpaid';

  return new;
end;
$$;

drop trigger if exists on_payment_confirmation_inserted on public.payment_confirmations;
create trigger on_payment_confirmation_inserted
  after insert on public.payment_confirmations
  for each row
  execute function public.handle_payment_confirmation_insert();

-- Backfill satu kali: ubah invoice 'unpaid' yang sudah memiliki payment_confirmations menjadi 'pending'
update public.invoices i
set status = 'pending'
where i.status = 'unpaid'
  and exists (
    select 1
    from public.payment_confirmations pc
    where pc.invoice_id = i.id
      and pc.resident_id = i.resident_id
  );
