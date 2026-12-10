-- Rollback untuk migration 20261211_integrasi_admin.sql
-- Mengembalikan trigger, index, dan fungsi ke kondisi sebelum migration.
-- Catatan: Data backfill tidak dihapus agar tidak menghilangkan data pengguna.

drop trigger if exists on_payment_confirmation_inserted on public.payment_confirmations;
drop function if exists public.handle_payment_confirmation_insert();
drop index if exists public.payment_confirmations_invoice_resident_uidx;

drop trigger if exists on_auth_user_metadata_updated on auth.users;
drop function if exists public.handle_user_metadata_update();

-- Kembalikan handle_new_user() ke versi sebelumnya (tanpa normalize_kos_name)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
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
    where lower(trim(name)) = lower(trim(coalesce(new.raw_user_meta_data ->> 'boarding_house_name', '')));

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

drop function if exists public.normalize_kos_name(text);
