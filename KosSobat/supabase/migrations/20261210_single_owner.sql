-- Batasi aplikasi KosSobat agar hanya memiliki 1 akun pemilik (pemilik@kossobat.com)
-- dan semua penghuni serta laporan masuk ke akun pemilik tersebut.

-- Hapus trigger lama terlebih dahulu agar proses pembersihan/penggabungan data tidak terblokir.
drop trigger if exists enforce_single_owner_users on public.users;
drop trigger if exists enforce_single_owner_profiles on public.profiles;
drop trigger if exists enforce_single_owner_properties on public.properties;

do $$
declare
  target_owner_id uuid;
  primary_property_id uuid;
  primary_property_name text;
  existing_owner_house text;
begin
  -- Cari akun pemilik@kossobat.com di auth.users jika sudah dibuat.
  select id into target_owner_id
  from auth.users
  where lower(email) = 'pemilik@kossobat.com'
  order by created_at asc
  limit 1;

  -- Ambil nama kos dari pemilik lama jika ada sebagai cadangan nama properti.
  select boarding_house_name into existing_owner_house
  from public.users
  where role = 'pemilik'
    and nullif(trim(boarding_house_name), '') is not null
  order by created_at asc
  limit 1;

  -- Sisakan maksimal 1 properti utama dan pindahkan seluruh relasi penghuni/laporan ke properti tersebut.
  select id, name
  into primary_property_id, primary_property_name
  from public.properties
  order by created_at asc
  limit 1;

  if primary_property_id is not null then
    update public.users
    set property_id = primary_property_id,
        boarding_house_name = primary_property_name
    where role = 'penghuni';

    update public.profiles
    set property_id = primary_property_id,
        boarding_house_name = primary_property_name
    where role = 'penghuni';

    update public.resident_details
    set property_id = primary_property_id
    where property_id is distinct from primary_property_id;

    update public.maintenance_reports
    set property_id = primary_property_id
    where property_id is distinct from primary_property_id;

    update public.announcements
    set property_id = primary_property_id
    where property_id is not null and property_id is distinct from primary_property_id;

    delete from public.properties
    where id <> primary_property_id;
  end if;

  -- Hapus role pemilik lama selain pemilik@kossobat.com agar hanya ada 1 akun pemilik.
  delete from public.profiles
  where role = 'pemilik'
    and (target_owner_id is null or id <> target_owner_id);

  delete from public.users
  where role = 'pemilik'
    and (target_owner_id is null or id <> target_owner_id);

  -- Jika pemilik@kossobat.com sudah ada di auth.users, pastikan properti & profilnya terhubung.
  if target_owner_id is not null then
    if primary_property_id is null then
      insert into public.properties (owner_id, name, address, type, room_count, floor_count)
      values (
        target_owner_id,
        coalesce(nullif(trim(existing_owner_house), ''), 'KosSobat'),
        '',
        'campur',
        20,
        2
      )
      returning id, name into primary_property_id, primary_property_name;
    else
      update public.properties
      set owner_id = target_owner_id
      where id = primary_property_id;
    end if;

    insert into public.profiles (id, role, name, boarding_house_name, property_id)
    values (target_owner_id, 'pemilik', 'Pemilik Kos', primary_property_name, primary_property_id)
    on conflict (id) do update set
      role = 'pemilik',
      property_id = excluded.property_id,
      boarding_house_name = coalesce(public.profiles.boarding_house_name, excluded.boarding_house_name);

    insert into public.users (id, email, full_name, role, boarding_house_name, property_id)
    values (target_owner_id, 'pemilik@kossobat.com', 'Pemilik Kos', 'pemilik', primary_property_name, primary_property_id)
    on conflict (id) do update set
      role = 'pemilik',
      property_id = excluded.property_id,
      boarding_house_name = coalesce(public.users.boarding_house_name, excluded.boarding_house_name);
  end if;

  -- Pastikan semua penghuni memiliki baris di resident_details yang mengarah ke properti utama.
  if primary_property_id is not null then
    insert into public.resident_details (
      id, property_id, full_name, email, phone, origin_address, room, floor,
      activity_status, institution, created_at
    )
    select
      u.id,
      primary_property_id,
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
      property_id = excluded.property_id,
      full_name = excluded.full_name,
      email = excluded.email,
      phone = excluded.phone,
      origin_address = coalesce(excluded.origin_address, public.resident_details.origin_address),
      room = excluded.room,
      floor = excluded.floor,
      activity_status = excluded.activity_status,
      institution = coalesce(excluded.institution, public.resident_details.institution);
  end if;
end;
$$;

create or replace function public.enforce_single_owner_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'properties' then
    if exists (select 1 from public.properties where id <> new.id) then
      raise exception 'Aplikasi hanya mengizinkan 1 properti kos untuk 1 akun pemilik.';
    end if;
    return new;
  end if;

  if new.role = 'pemilik' then
    if tg_table_name = 'users' and exists (
      select 1 from public.users where role = 'pemilik' and id <> new.id
    ) then
      raise exception 'Aplikasi hanya mengizinkan 1 akun pemilik.';
    end if;
    if tg_table_name = 'profiles' and exists (
      select 1 from public.profiles where role = 'pemilik' and id <> new.id
    ) then
      raise exception 'Aplikasi hanya mengizinkan 1 akun pemilik.';
    end if;
  end if;
  return new;
end;
$$;

create trigger enforce_single_owner_users
  before insert or update on public.users
  for each row execute function public.enforce_single_owner_account();

create trigger enforce_single_owner_profiles
  before insert or update on public.profiles
  for each row execute function public.enforce_single_owner_account();

create trigger enforce_single_owner_properties
  before insert or update on public.properties
  for each row execute function public.enforce_single_owner_account();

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

    -- Pastikan penghuni yang sudah ada sebelum akun pemilik dibuat ikut terhubung ke properti utama.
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
    if coalesce(new.raw_user_meta_data ->> 'activity_status', '') not in ('mahasiswa', 'karyawan')
      or trim(coalesce(new.raw_user_meta_data ->> 'institution', '')) = '' then
      raise exception 'Status dan kampus atau tempat kerja wajib diisi.';
    end if;

    requested_boarding_house := nullif(trim(coalesce(new.raw_user_meta_data ->> 'boarding_house_name', '')), '');
    if requested_boarding_house is not null then
      select count(*), (array_agg(id))[1], (array_agg(name))[1]
      into property_match_count, new_property_id, matched_property_name
      from public.properties
      where lower(trim(name)) = lower(requested_boarding_house);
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
    new.raw_user_meta_data ->> 'activity_status',
    new.raw_user_meta_data ->> 'institution',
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
