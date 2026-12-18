-- Memulihkan akun pemilik beserta properti dan tautan penghuni setelah data di
-- schema public terhapus (mis. "delete all rows" / truncate di Supabase Table Editor).
-- Trigger handle_new_user hanya berjalan saat akun auth BARU dibuat, sehingga akun
-- pemilik yang sudah ada di auth.users tidak otomatis mendapat baris profiles,
-- users, dan properties lagi. Akibatnya halaman pemilik menampilkan
-- "Properti belum tersedia / Data properti belum ditemukan di akun ini."
--
-- Migration ini idempotent dan aman dijalankan berulang.
-- Jika akun pemilik memakai email selain pemilik@kossobat.com dan metadata
-- role-nya bukan 'pemilik', isi dulu metadata role pemilik:
--   update auth.users
--   set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"role":"pemilik"}'::jsonb
--   where lower(email) = 'email-pemilik-anda@contoh.com';

do $$
declare
  v_owner_id uuid;
  v_owner_email text;
  v_owner_meta jsonb;
  v_owner_name text;
  v_property_id uuid;
  v_property_name text;
  v_property_address text;
  v_property_type text;
  v_room_count integer;
  v_floor_count integer;
begin
  -- 1. Cari akun pemilik di auth.users.
  select u.id, u.email, u.raw_user_meta_data
  into v_owner_id, v_owner_email, v_owner_meta
  from auth.users u
  where lower(u.email) = 'pemilik@kossobat.com'
  order by u.created_at asc
  limit 1;

  if v_owner_id is null then
    select u.id, u.email, u.raw_user_meta_data
    into v_owner_id, v_owner_email, v_owner_meta
    from auth.users u
    where u.raw_user_meta_data ->> 'role' = 'pemilik'
    order by u.created_at asc
    limit 1;
  end if;

  if v_owner_id is null then
    raise notice 'Akun pemilik tidak ditemukan di auth.users. Buat akun pemilik@kossobat.com atau isi metadata role=pemilik pada akun pemilik.';
    return;
  end if;

  v_owner_meta := coalesce(v_owner_meta, '{}'::jsonb);
  v_owner_name := coalesce(
    nullif(trim(v_owner_meta ->> 'name'), ''),
    case
      when lower(coalesce(v_owner_email, '')) = 'pemilik@kossobat.com' then 'Pemilik Kos'
      else split_part(coalesce(v_owner_email, 'Pemilik'), '@', 1)
    end
  );

  -- 2. Bersihkan akun pemilik lain yang mungkin tersisa agar trigger 1 pemilik tidak bentrok.
  delete from public.profiles where role = 'pemilik' and id <> v_owner_id;
  delete from public.users where role = 'pemilik' and id <> v_owner_id;

  -- 3. Buat ulang baris profiles dan users yang hilang untuk semua akun auth.
  insert into public.profiles (
    id, role, name, phone, room, floor, boarding_house_name, created_at
  )
  select
    u.id,
    case when u.id = v_owner_id then 'pemilik' else 'penghuni' end,
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
      case
        when lower(coalesce(u.email, '')) = 'pemilik@kossobat.com' then 'Pemilik Kos'
        else split_part(coalesce(u.email, 'pengguna'), '@', 1)
      end
    ),
    nullif(trim(u.raw_user_meta_data ->> 'phone'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'room'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'floor'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'boarding_house_name'), ''),
    coalesce(u.created_at, now())
  from auth.users u
  where not exists (select 1 from public.profiles p where p.id = u.id);

  insert into public.users (
    id, email, full_name, origin_address, phone, role, activity_status,
    institution, room, floor, boarding_house_name, created_at
  )
  select
    u.id,
    coalesce(u.email, u.id::text || '@unknown.local'),
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
      case
        when lower(coalesce(u.email, '')) = 'pemilik@kossobat.com' then 'Pemilik Kos'
        else split_part(coalesce(u.email, 'pengguna'), '@', 1)
      end
    ),
    nullif(trim(u.raw_user_meta_data ->> 'origin_address'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'phone'), ''),
    case when u.id = v_owner_id then 'pemilik' else 'penghuni' end,
    nullif(trim(u.raw_user_meta_data ->> 'activity_status'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'institution'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'room'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'floor'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'boarding_house_name'), ''),
    coalesce(u.created_at, now())
  from auth.users u
  where not exists (select 1 from public.users us where us.id = u.id);

  -- 4. Pastikan baris pemilik yang sudah ada berrole 'pemilik'.
  update public.profiles set role = 'pemilik' where id = v_owner_id and role <> 'pemilik';
  update public.users set role = 'pemilik' where id = v_owner_id and role <> 'pemilik';

  -- 5. Pastikan properti pemilik tersedia.
  select p.id, p.name
  into v_property_id, v_property_name
  from public.properties p
  order by p.created_at asc
  limit 1;

  if v_property_id is not null then
    update public.properties
    set owner_id = v_owner_id
    where id = v_property_id and owner_id <> v_owner_id;
  else
    v_property_name := coalesce(
      nullif(trim(v_owner_meta ->> 'boarding_house_name'), ''),
      'KosSobat'
    );
    v_property_address := coalesce(
      nullif(trim(v_owner_meta ->> 'property_address'), ''),
      'Alamat kos belum diisi'
    );
    v_property_type := case
      when (v_owner_meta ->> 'property_type') in ('putra', 'putri', 'campur')
        then v_owner_meta ->> 'property_type'
      else 'campur'
    end;

    v_room_count := case
      when coalesce(v_owner_meta ->> 'room_count', '') ~ '^[0-9]{1,6}$'
        then nullif((v_owner_meta ->> 'room_count')::integer, 0)
    end;
    if v_room_count is null then
      v_room_count := nullif(
        jsonb_array_length(coalesce(v_owner_meta -> 'rooms', '[]'::jsonb)),
        0
      );
    end if;
    v_room_count := coalesce(v_room_count, 20);

    v_floor_count := case
      when coalesce(v_owner_meta ->> 'floor_count', '') ~ '^[0-9]{1,6}$'
        then nullif((v_owner_meta ->> 'floor_count')::integer, 0)
    end;
    if v_floor_count is null then
      select nullif(count(distinct r.value ->> 'floor'), 0)
      into v_floor_count
      from jsonb_array_elements(coalesce(v_owner_meta -> 'rooms', '[]'::jsonb)) as r(value);
    end if;
    v_floor_count := coalesce(v_floor_count, 2);

    insert into public.properties (owner_id, name, address, type, room_count, floor_count)
    values (v_owner_id, v_property_name, v_property_address, v_property_type, v_room_count, v_floor_count)
    returning id, name into v_property_id, v_property_name;

    insert into public.property_rooms (property_id, number, floor)
    select v_property_id, r.value ->> 'number', r.value ->> 'floor'
    from jsonb_array_elements(coalesce(v_owner_meta -> 'rooms', '[]'::jsonb)) as r(value)
    where coalesce(trim(r.value ->> 'number'), '') <> ''
      and coalesce(trim(r.value ->> 'floor'), '') <> ''
    on conflict (property_id, number) do nothing;
  end if;

  select p.room_count, p.floor_count
  into v_room_count, v_floor_count
  from public.properties p
  where p.id = v_property_id;
  v_room_count := coalesce(v_room_count, 0);
  v_floor_count := coalesce(v_floor_count, 0);

  -- 6. Tautkan pemilik dan seluruh penghuni ke properti utama.
  update public.profiles
  set property_id = v_property_id,
      boarding_house_name = v_property_name
  where id = v_owner_id or role = 'penghuni';

  update public.users
  set property_id = v_property_id,
      boarding_house_name = v_property_name
  where id = v_owner_id or role = 'penghuni';

  -- 7. Buat ulang resident_details yang hilang. Kamar/lantai yang tidak valid,
  --    ganda, atau sudah terisi dikosongkan agar tidak melanggar validasi kamar.
  with candidates as (
    select
      u.id,
      u.full_name,
      a.email,
      u.phone,
      coalesce(u.origin_address, a.raw_user_meta_data ->> 'origin_address') as origin_address,
      u.room,
      u.floor,
      u.activity_status,
      coalesce(u.institution, a.raw_user_meta_data ->> 'institution') as institution,
      coalesce(u.created_at, now()) as created_at,
      row_number() over (
        partition by
          (case when trim(coalesce(u.room, '')) ~ '^[0-9]{1,9}$' then trim(u.room)::integer end),
          (case when trim(coalesce(u.floor, '')) ~ '^[0-9]{1,9}$' then trim(u.floor)::integer end)
        order by u.created_at asc nulls last, u.id
      ) as room_rank
    from public.users u
    join auth.users a on a.id = u.id
    where u.role = 'penghuni'
      and not exists (select 1 from public.resident_details rd where rd.id = u.id)
  ),
  occupied as (
    select distinct
      (case when trim(coalesce(room, '')) ~ '^[0-9]{1,9}$' then trim(room)::integer end) as room_number,
      (case when trim(coalesce(floor, '')) ~ '^[0-9]{1,9}$' then trim(floor)::integer end) as floor_number
    from public.resident_details
    where property_id = v_property_id
      and trim(coalesce(room, '')) ~ '^[0-9]{1,9}$'
      and trim(coalesce(floor, '')) ~ '^[0-9]{1,9}$'
  ),
  valid as (
    select
      c.*,
      (
        (case when trim(coalesce(c.room, '')) ~ '^[0-9]{1,9}$' then trim(c.room)::integer end)
          between 1 and v_room_count
        and (case when trim(coalesce(c.floor, '')) ~ '^[0-9]{1,9}$' then trim(c.floor)::integer end)
          between 1 and v_floor_count
        and c.room_rank = 1
        and not exists (
          select 1 from occupied o
          where o.room_number = (case when trim(coalesce(c.room, '')) ~ '^[0-9]{1,9}$' then trim(c.room)::integer end)
            and o.floor_number = (case when trim(coalesce(c.floor, '')) ~ '^[0-9]{1,9}$' then trim(c.floor)::integer end)
        )
      ) as room_ok
    from candidates c
  )
  insert into public.resident_details (
    id, property_id, full_name, email, phone, origin_address, room, floor,
    activity_status, institution, created_at
  )
  select
    v.id,
    v_property_id,
    v.full_name,
    v.email,
    v.phone,
    v.origin_address,
    case when v.room_ok then (trim(v.room)::integer)::text else null end,
    case when v.room_ok then (trim(v.floor)::integer)::text else null end,
    v.activity_status,
    v.institution,
    v.created_at
  from valid v;

  raise notice 'Pemulihan selesai. Pemilik: % (%), properti: % (%).',
    v_owner_email, v_owner_id, v_property_name, v_property_id;
end;
$$;
