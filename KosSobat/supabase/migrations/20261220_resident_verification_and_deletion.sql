-- Verifikasi pendaftaran penghuni baru oleh pemilik kos & penghapusan akun penghuni saat pindah/keluar.
--
-- 1. Penghuni baru yang mendaftar lewat register berstatus verification_status = 'pending'.
--    Kamar yang dipilih disimpan di requested_room / requested_floor dan belum mengisi kamar aktif
--    sebelum pemilik menyetujui pendaftaran.
-- 2. Pemilik dapat menyetujui pendaftaran via RPC approve_resident_registration (mengisi kamar &
--    mengaktifkan akun menjadi 'approved'), mengosongkan kamar via vacate_resident_room,
--    atau menolak pendaftaran / menghapus akun penghuni yang keluar kos via delete_resident_account
--    (menghapus akun dari auth.users beserta data terkait sehingga kamar otomatis menjadi kosong).

alter table public.profiles
  add column if not exists verification_status text not null default 'approved';
alter table public.profiles
  drop constraint if exists profiles_verification_status_check;
alter table public.profiles
  add constraint profiles_verification_status_check
  check (verification_status in ('pending', 'approved', 'rejected'));

alter table public.users
  add column if not exists verification_status text not null default 'approved';
alter table public.users
  drop constraint if exists users_verification_status_check;
alter table public.users
  add constraint users_verification_status_check
  check (verification_status in ('pending', 'approved', 'rejected'));
grant select (verification_status) on public.users to authenticated;

alter table public.resident_details
  add column if not exists verification_status text not null default 'approved';
alter table public.resident_details
  drop constraint if exists resident_details_verification_status_check;
alter table public.resident_details
  add constraint resident_details_verification_status_check
  check (verification_status in ('pending', 'approved', 'rejected'));
alter table public.resident_details
  add column if not exists requested_room text;
alter table public.resident_details
  add column if not exists requested_floor text;

-- Sinkronisasi perubahan pada resident_details (kamar, lantai, dan status verifikasi) ke users & profiles.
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
      floor = new.floor,
      verification_status = new.verification_status
  where id = new.id and role = 'penghuni';

  update public.profiles
  set room = new.room,
      floor = new.floor,
      verification_status = new.verification_status
  where id = new.id and role = 'penghuni';

  return new;
end;
$$;

-- Izinkan RPC milik pemilik menyinkronkan metadata hunian saat menyetujui atau mengosongkan kamar.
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
  if current_setting('app.allow_owner_resident_sync', true) = 'on' then
    return new;
  end if;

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

-- Pastikan check_resident_room_availability memeriksa penghuni aktif ('approved') yang menempati kamar.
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
      and resident.verification_status = 'approved'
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

-- Perbarui handle_new_user agar penghuni baru masuk dalam status 'pending' (menunggu verifikasi pemilik).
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
  is_owner_account boolean;
  resolved_verification_status text;
begin
  is_owner_account := (
    new.raw_user_meta_data ->> 'role' = 'pemilik'
    or (
      lower(new.email) = 'pemilik@kossobat.com'
      and not exists (select 1 from public.users where role = 'pemilik')
    )
  );

  if is_owner_account then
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
      activity_status, institution, verification_status, created_at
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
      coalesce(u.verification_status, 'approved'),
      u.created_at
    from public.users u
    join auth.users a on a.id = u.id
    where u.role = 'penghuni'
    on conflict (id) do update set
      property_id = excluded.property_id;

    resolved_verification_status := 'approved';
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

    if exists (
      select 1
      from public.resident_details resident
      where resident.property_id = new_property_id
        and resident.verification_status = 'approved'
        and (case when trim(coalesce(resident.room, '')) ~ '^[0-9]{1,9}$'
              then trim(resident.room)::integer end) = normalized_room::integer
        and (case when trim(coalesce(resident.floor, '')) ~ '^[0-9]{1,9}$'
              then trim(resident.floor)::integer end) = normalized_floor::integer
    ) then
      raise exception 'Kamar % lantai % sudah ditempati. Pilih kamar lain.',
        normalized_room::integer,
        normalized_floor::integer;
    end if;

    resolved_verification_status := 'pending';
  else
    resolved_verification_status := 'approved';
  end if;

  insert into public.profiles (
    id, role, name, phone, room, floor, boarding_house_name, verification_status
  )
  values (
    new.id,
    case
      when is_owner_account then 'pemilik'
      else coalesce(new.raw_user_meta_data ->> 'role', 'penghuni')
    end,
    coalesce(
      new.raw_user_meta_data ->> 'name',
      case when lower(new.email) = 'pemilik@kossobat.com' then 'Pemilik Kos' else split_part(new.email, '@', 1) end
    ),
    new.raw_user_meta_data ->> 'phone',
    case when resolved_verification_status = 'pending' then null else new.raw_user_meta_data ->> 'room' end,
    case when resolved_verification_status = 'pending' then null else new.raw_user_meta_data ->> 'floor' end,
    coalesce(matched_property_name, new.raw_user_meta_data ->> 'boarding_house_name'),
    resolved_verification_status
  )
  on conflict (id) do nothing;

  if new_property_id is not null then
    update public.profiles set property_id = new_property_id where id = new.id;
  end if;

  insert into public.users (
    id, email, full_name, origin_address, phone, role, activity_status, institution,
    room, floor, boarding_house_name, property_id, verification_status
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
      when is_owner_account then 'pemilik'
      else coalesce(new.raw_user_meta_data ->> 'role', 'penghuni')
    end,
    nullif(trim(new.raw_user_meta_data ->> 'activity_status'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'institution'), ''),
    case when resolved_verification_status = 'pending' then null else new.raw_user_meta_data ->> 'room' end,
    case when resolved_verification_status = 'pending' then null else new.raw_user_meta_data ->> 'floor' end,
    coalesce(matched_property_name, new.raw_user_meta_data ->> 'boarding_house_name'),
    new_property_id,
    resolved_verification_status
  )
  on conflict (id) do nothing;

  if not is_owner_account
    and coalesce(new.raw_user_meta_data ->> 'role', 'penghuni') = 'penghuni'
    and lower(new.email) <> 'pemilik@kossobat.com' then
    insert into public.resident_details (
      id, property_id, full_name, email, phone, origin_address, room, floor,
      requested_room, requested_floor, activity_status, institution, verification_status
    ) values (
      new.id,
      new_property_id,
      coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
      new.email,
      new.raw_user_meta_data ->> 'phone',
      new.raw_user_meta_data ->> 'origin_address',
      null,
      null,
      (normalized_room::integer)::text,
      (normalized_floor::integer)::text,
      nullif(trim(new.raw_user_meta_data ->> 'activity_status'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'institution'), ''),
      'pending'
    )
    on conflict (id) do update set
      property_id = excluded.property_id,
      full_name = excluded.full_name,
      email = excluded.email,
      phone = excluded.phone,
      origin_address = excluded.origin_address,
      room = excluded.room,
      floor = excluded.floor,
      requested_room = excluded.requested_room,
      requested_floor = excluded.requested_floor,
      activity_status = excluded.activity_status,
      institution = excluded.institution,
      verification_status = excluded.verification_status;
  end if;

  return new;
end;
$$;

-- RPC pemilik: setujui & aktifkan akun penghuni baru serta tetapkan kamarnya.
create or replace function public.approve_resident_registration(
  p_resident_id uuid,
  p_room text default null,
  p_floor text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid;
  resident_row public.resident_details%rowtype;
  property_name text;
  target_room text;
  target_floor text;
begin
  caller_id := auth.uid();
  if caller_id is null then
    raise exception 'Sesi pemilik tidak valid. Silakan masuk ulang.';
  end if;

  select rd.*
  into resident_row
  from public.resident_details rd
  join public.properties p on p.id = rd.property_id
  where rd.id = p_resident_id
    and p.owner_id = caller_id
  limit 1;

  if not found then
    raise exception 'Data penghuni tidak ditemukan pada properti Anda.';
  end if;

  select p.name
  into property_name
  from public.properties p
  where p.id = resident_row.property_id;

  target_room := coalesce(nullif(trim(p_room), ''), resident_row.requested_room, resident_row.room);
  target_floor := coalesce(nullif(trim(p_floor), ''), resident_row.requested_floor, resident_row.floor);

  if trim(coalesce(target_room, '')) = '' or trim(coalesce(target_floor, '')) = '' then
    raise exception 'Nomor kamar dan lantai wajib diisi untuk memverifikasi penghuni.';
  end if;

  update public.resident_details
  set room = target_room,
      floor = target_floor,
      requested_room = null,
      requested_floor = null,
      verification_status = 'approved'
  where id = p_resident_id
  returning * into resident_row;

  perform set_config('app.allow_owner_resident_sync', 'on', true);

  update auth.users
  set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
    'room', resident_row.room,
    'floor', resident_row.floor,
    'boarding_house_name', coalesce(property_name, ''),
    'verification_status', 'approved'
  )
  where id = p_resident_id;

  return jsonb_build_object(
    'id', p_resident_id,
    'verification_status', resident_row.verification_status,
    'room', resident_row.room,
    'floor', resident_row.floor
  );
end;
$$;

revoke all on function public.approve_resident_registration(uuid, text, text) from public;
grant execute on function public.approve_resident_registration(uuid, text, text) to authenticated;

-- RPC pemilik: kosongkan kamar penghuni (mis. pindah kamar / keluar sementara).
create or replace function public.vacate_resident_room(
  p_resident_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid;
  resident_row public.resident_details%rowtype;
begin
  caller_id := auth.uid();
  if caller_id is null then
    raise exception 'Sesi pemilik tidak valid. Silakan masuk ulang.';
  end if;

  select rd.*
  into resident_row
  from public.resident_details rd
  join public.properties p on p.id = rd.property_id
  where rd.id = p_resident_id
    and p.owner_id = caller_id
  limit 1;

  if not found then
    raise exception 'Data penghuni tidak ditemukan pada properti Anda.';
  end if;

  update public.resident_details
  set room = null,
      floor = null,
      requested_room = null,
      requested_floor = null
  where id = p_resident_id;

  perform set_config('app.allow_owner_resident_sync', 'on', true);

  update auth.users
  set raw_user_meta_data = (coalesce(raw_user_meta_data, '{}'::jsonb) - 'room' - 'floor')
  where id = p_resident_id;

  return jsonb_build_object('vacated', true, 'id', p_resident_id);
end;
$$;

revoke all on function public.vacate_resident_room(uuid) from public;
grant execute on function public.vacate_resident_room(uuid) to authenticated;

-- RPC pemilik: hapus akun penghuni (penghuni keluar kos / tolak pendaftar).
-- Menghapus akun dari auth.users memicu cascade ke profiles, users, dan resident_details
-- sehingga kamar yang ditempati otomatis menjadi kosong dan bisa dipakai pendaftar baru.
create or replace function public.delete_resident_account(
  p_resident_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid;
  target_role text;
  owns_resident boolean;
begin
  caller_id := auth.uid();
  if caller_id is null then
    raise exception 'Sesi pemilik tidak valid. Silakan masuk ulang.';
  end if;

  if p_resident_id = caller_id then
    raise exception 'Akun pemilik utama tidak dapat dihapus.';
  end if;

  select u.role
  into target_role
  from public.users u
  where u.id = p_resident_id;

  if target_role = 'pemilik' then
    raise exception 'Akun pemilik utama tidak dapat dihapus.';
  end if;

  select exists (
    select 1
    from public.properties p
    where p.owner_id = caller_id
      and (
        exists (
          select 1
          from public.resident_details rd
          where rd.id = p_resident_id and rd.property_id = p.id
        )
        or exists (
          select 1
          from public.users u
          where u.id = p_resident_id and u.property_id = p.id and u.role = 'penghuni'
        )
      )
  ) into owns_resident;

  if not owns_resident then
    raise exception 'Penghuni tidak ditemukan pada properti Anda.';
  end if;

  delete from public.resident_details where id = p_resident_id;
  delete from public.users where id = p_resident_id and role = 'penghuni';
  delete from public.profiles where id = p_resident_id and role = 'penghuni';
  delete from auth.users where id = p_resident_id;

  return jsonb_build_object('deleted', true, 'id', p_resident_id);
end;
$$;

revoke all on function public.delete_resident_account(uuid) from public;
grant execute on function public.delete_resident_account(uuid) to authenticated;
