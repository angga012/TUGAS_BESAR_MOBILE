-- Jalankan di Supabase SQL Editor sebelum memakai login, dashboard, dan konfirmasi pembayaran.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('penghuni', 'pemilik')),
  name text not null,
  phone text,
  room text,
  floor text,
  boarding_house_name text,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists floor text;

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  address text not null,
  type text not null check (type in ('putra', 'putri', 'campur')),
  room_count integer not null default 0 check (room_count >= 0),
  floor_count integer not null default 0 check (floor_count >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.property_rooms (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  number text not null,
  floor text not null,
  unique (property_id, number)
);

alter table public.properties add column if not exists room_count integer not null default 0 check (room_count >= 0);
alter table public.properties add column if not exists floor_count integer not null default 0 check (floor_count >= 0);

update public.properties p
set room_count = coalesce((select count(*) from public.property_rooms r where r.property_id = p.id), 0),
    floor_count = coalesce((select count(distinct r.floor) from public.property_rooms r where r.property_id = p.id), 0)
where p.room_count = 0 and p.floor_count = 0;

alter table public.profiles add column if not exists property_id uuid references public.properties(id) on delete set null;

-- Data diri akun aplikasi. auth.users tetap dikelola Supabase Auth.
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  origin_address text,
  phone text,
  role text not null check (role in ('penghuni', 'pemilik')),
  activity_status text,
  institution text,
  room text,
  floor text,
  boarding_house_name text,
  property_id uuid references public.properties(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.users drop constraint if exists users_activity_status_check;
-- Pekerjaan penghuni berupa teks bebas: hapus constraint activity_status apa pun namanya.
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
alter table public.users add column if not exists origin_address text;

-- Isi juga akun yang sudah terdaftar sebelum tabel users ditambahkan.
insert into public.users (
  id, email, full_name, origin_address, phone, role, activity_status, institution,
  room, floor, boarding_house_name, property_id
)
select
  p.id,
  a.email,
  p.name,
  a.raw_user_meta_data ->> 'origin_address',
  p.phone,
  p.role,
  a.raw_user_meta_data ->> 'activity_status',
  a.raw_user_meta_data ->> 'institution',
  p.room,
  p.floor,
  p.boarding_house_name,
  p.property_id
from public.profiles p
join auth.users a on a.id = p.id
on conflict (id) do nothing;

create table if not exists public.resident_details (
  id uuid primary key references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  full_name text not null,
  email text,
  phone text,
  origin_address text,
  room text,
  floor text,
  activity_status text,
  institution text,
  created_at timestamptz not null default now()
);
create index if not exists resident_details_property_room_idx
  on public.resident_details (property_id, room);

-- Hubungkan akun penghuni lama ke properti dengan nama kos yang cocok unik.
with matched as (
  select u.id, min(p.id::text)::uuid as property_id
  from public.users u
  join public.properties p on lower(trim(p.name)) = lower(trim(u.boarding_house_name))
  where u.role = 'penghuni'
  group by u.id
  having count(p.id) = 1
)
update public.users u set property_id = matched.property_id
from matched where u.id = matched.id and u.property_id is null;

with matched as (
  select u.id, min(p.id::text)::uuid as property_id
  from public.users u
  join public.properties p on lower(trim(p.name)) = lower(trim(u.boarding_house_name))
  where u.role = 'penghuni'
  group by u.id
  having count(p.id) = 1
)
update public.profiles p set property_id = matched.property_id
from matched where p.id = matched.id and p.property_id is null;

insert into public.resident_details (
  id, property_id, full_name, email, phone, origin_address, room, floor,
  activity_status, institution, created_at
)
select u.id, u.property_id, u.full_name, a.email, u.phone,
  a.raw_user_meta_data ->> 'origin_address', u.room, u.floor,
  u.activity_status, u.institution, u.created_at
from public.users u
join auth.users a on a.id = u.id
where u.role = 'penghuni' and u.property_id is not null
on conflict (id) do nothing;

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

update public.users u
set origin_address = coalesce(rd.origin_address, a.raw_user_meta_data ->> 'origin_address', u.origin_address),
    institution = coalesce(u.institution, rd.institution, a.raw_user_meta_data ->> 'institution')
from auth.users a
left join public.resident_details rd on rd.id = a.id
where u.id = a.id
  and u.role = 'penghuni'
  and (u.origin_address is null or u.institution is null);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  resident_id uuid not null references public.profiles(id) on delete cascade,
  period text not null,
  total bigint not null check (total >= 0),
  due_date date not null,
  status text not null default 'unpaid' check (status in ('unpaid', 'pending', 'paid')),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.invoices add column if not exists updated_at timestamptz;
update public.invoices set updated_at = coalesce(created_at, now()) where updated_at is null;
alter table public.invoices alter column updated_at set default now();
alter table public.invoices alter column updated_at set not null;

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'info' check (category in ('penting', 'agenda', 'info')),
  title text not null,
  content text not null,
  published_at timestamptz not null default now(),
  manager_note text,
  created_by uuid references auth.users(id) on delete set null default auth.uid()
);
alter table public.announcements add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.announcements alter column created_by set default auth.uid();
alter table public.announcements add column if not exists updated_at timestamptz not null default now();
update public.announcements set updated_at = coalesce(published_at, now()) where updated_at is null;

create table if not exists public.payment_confirmations (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  resident_id uuid not null references public.profiles(id) on delete cascade,
  payment_method text not null,
  proof_path text,
  submitted_at timestamptz not null default now()
);
alter table public.payment_confirmations add column if not exists proof_path text;

alter table public.profiles enable row level security;
alter table public.invoices enable row level security;
alter table public.announcements enable row level security;
grant select on public.announcements to authenticated;
grant insert on public.announcements to authenticated;
grant delete on public.announcements to authenticated;
grant update (name, phone) on public.profiles to authenticated;
grant update (name, address, type, room_count, floor_count) on public.properties to authenticated;
alter table public.payment_confirmations enable row level security;
alter table public.properties enable row level security;
alter table public.property_rooms enable row level security;
alter table public.users enable row level security;
alter table public.resident_details enable row level security;
revoke all on public.users from anon, authenticated;
grant select (id, full_name, role, room, boarding_house_name, property_id) on public.users to authenticated;
revoke select (origin_address, institution) on public.users from anon;
grant select (origin_address, institution) on public.users to authenticated;
revoke all on public.resident_details from anon, authenticated;
grant select on public.resident_details to authenticated;
grant update (room, floor) on public.resident_details to authenticated;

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

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid references auth.users(id) on delete cascade,
  content text not null check (length(trim(content)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_group_created_idx
  on public.chat_messages (created_at) where recipient_id is null;
create index if not exists chat_messages_direct_pair_created_idx
  on public.chat_messages (sender_id, recipient_id, created_at);

alter table public.chat_messages enable row level security;
revoke all on public.chat_messages from anon, authenticated;
grant select, insert on public.chat_messages to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'chat_messages'
    ) then
    execute 'alter publication supabase_realtime add table public.chat_messages';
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

drop trigger if exists enforce_single_owner_users on public.users;
create trigger enforce_single_owner_users
  before insert or update on public.users
  for each row execute function public.enforce_single_owner_account();

drop trigger if exists enforce_single_owner_profiles on public.profiles;
create trigger enforce_single_owner_profiles
  before insert or update on public.profiles
  for each row execute function public.enforce_single_owner_account();

drop trigger if exists enforce_single_owner_properties on public.properties;
create trigger enforce_single_owner_properties
  before insert or update on public.properties
  for each row execute function public.enforce_single_owner_account();

-- Buat profil saat akun Auth baru dibuat, termasuk saat verifikasi email aktif.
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

drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists "Owners can update their own contact profile" on public.profiles;
create policy "Owners can update their own contact profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) and role = 'pemilik')
  with check (id = (select auth.uid()) and role = 'pemilik');
drop policy if exists "Users can read their own user data" on public.users;
create policy "Users can read their own user data"
  on public.users for select to authenticated using ((select auth.uid()) is not null);
drop policy if exists "Residents can read their own private details" on public.resident_details;
create policy "Residents can read their own private details"
  on public.resident_details for select to authenticated
  using (id = (select auth.uid()));
drop policy if exists "Owners can read residents in their property" on public.resident_details;
create policy "Owners can read residents in their property"
  on public.resident_details for select to authenticated
  using (
    exists (
      select 1 from public.properties
      where properties.id = resident_details.property_id
        and properties.owner_id = (select auth.uid())
    )
  );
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
drop policy if exists "Authenticated users can read chat messages" on public.chat_messages;
create policy "Authenticated users can read chat messages"
  on public.chat_messages for select to authenticated
  using (
    recipient_id is null
    or sender_id = (select auth.uid())
    or recipient_id = (select auth.uid())
  );
drop policy if exists "Users can send group or allowed direct messages" on public.chat_messages;
create policy "Users can send group or allowed direct messages"
  on public.chat_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and (
      recipient_id is null
      or exists (
        select 1
        from public.users sender
        join public.users recipient on recipient.id = recipient_id
        where sender.id = (select auth.uid())
          and (
            (sender.role = 'penghuni' and recipient.role in ('penghuni', 'pemilik'))
            or (sender.role = 'pemilik' and recipient.role = 'penghuni')
          )
      )
    )
  );
drop policy if exists "Residents can read their own invoices" on public.invoices;
create policy "Residents can read their own invoices"
  on public.invoices for select to authenticated using (resident_id = (select auth.uid()));
drop policy if exists "Authenticated users can read announcements" on public.announcements;
create policy "Authenticated users can read announcements"
  on public.announcements for select to authenticated using (true);
drop policy if exists "Owners can publish announcements" on public.announcements;
create policy "Owners can publish announcements"
  on public.announcements for insert to authenticated
  with check (
    exists (
      select 1 from public.users
      where users.id = (select auth.uid()) and users.role = 'pemilik'
    )
  );
drop policy if exists "Owners can read their own properties" on public.properties;
create policy "Owners can read their own properties"
  on public.properties for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "Owners can update their own properties" on public.properties;
create policy "Owners can update their own properties"
  on public.properties for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
drop policy if exists "Owners can read rooms in their properties" on public.property_rooms;
create policy "Owners can read rooms in their properties"
  on public.property_rooms for select to authenticated
  using (exists (select 1 from public.properties where properties.id = property_id and properties.owner_id = (select auth.uid())));
drop policy if exists "Residents can submit their own payment confirmations" on public.payment_confirmations;
create policy "Residents can submit their own payment confirmations"
  on public.payment_confirmations for insert to authenticated
  with check (
    resident_id = (select auth.uid())
    and exists (
      select 1 from public.invoices
      where invoices.id = invoice_id and invoices.resident_id = (select auth.uid())
    )
  );
drop policy if exists "Residents can read their own payment confirmations" on public.payment_confirmations;
create policy "Residents can read their own payment confirmations"
  on public.payment_confirmations for select to authenticated using (resident_id = (select auth.uid()));

-- Fitur laporan penghuni dan relasi akses pemilik. Diselaraskan dengan migration 20261130_owner_resident_features.sql.
-- Scope announcements to a property and add resident maintenance reports.
alter table public.announcements
  add column if not exists property_id uuid references public.properties(id) on delete cascade;

-- Hubungkan akun penghuni lama ke kos berdasarkan nama yang cocok dan unik.
with matched as (
  select u.id, min(p.id::text)::uuid as property_id
  from public.users u
  join public.properties p on lower(trim(p.name)) = lower(trim(u.boarding_house_name))
  where u.role = 'penghuni' and u.property_id is null
  group by u.id
  having count(p.id) = 1
)
update public.users u
set property_id = matched.property_id
from matched
where u.id = matched.id;

update public.profiles p
set property_id = u.property_id
from public.users u
where p.id = u.id
  and p.property_id is null
  and u.property_id is not null;

update public.resident_details rd
set property_id = u.property_id
from public.users u
where rd.id = u.id
  and rd.property_id is distinct from u.property_id
  and u.role = 'penghuni'
  and u.property_id is not null;
create table if not exists public.maintenance_reports (
  id uuid primary key default gen_random_uuid(),
  resident_id uuid not null references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 120),
  description text not null check (length(trim(description)) between 1 and 2000),
  status text not null default 'baru' check (status in ('baru', 'diproses', 'selesai')),
  attachment_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.maintenance_reports add column if not exists attachment_path text;

create index if not exists maintenance_reports_property_created_idx
  on public.maintenance_reports (property_id, created_at desc);
create index if not exists maintenance_reports_resident_created_idx
  on public.maintenance_reports (resident_id, created_at desc);

alter table public.maintenance_reports enable row level security;
grant select, insert, update on public.maintenance_reports to authenticated;

drop policy if exists "Residents can read their own maintenance reports" on public.maintenance_reports;
create policy "Residents can read their own maintenance reports"
  on public.maintenance_reports for select to authenticated
  using (resident_id = (select auth.uid()));

drop policy if exists "Residents can read property maintenance reports" on public.maintenance_reports;
create policy "Residents can read property maintenance reports"
  on public.maintenance_reports for select to authenticated
  using (
    resident_id = (select auth.uid())
    or exists (
      select 1 from public.users
      where users.id = (select auth.uid())
        and users.role = 'penghuni'
        and users.property_id = maintenance_reports.property_id
    )
  );

drop policy if exists "Owners can read maintenance reports for their property" on public.maintenance_reports;
create policy "Owners can read maintenance reports for their property"
  on public.maintenance_reports for select to authenticated
  using (
    exists (
      select 1 from public.properties
      where properties.id = maintenance_reports.property_id
        and properties.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Residents can submit reports for their property" on public.maintenance_reports;
create policy "Residents can submit reports for their property"
  on public.maintenance_reports for insert to authenticated
  with check (
    resident_id = (select auth.uid())
    and exists (
      select 1 from public.users
      where users.id = (select auth.uid())
        and users.role = 'penghuni'
        and users.property_id = maintenance_reports.property_id
    )
  );

drop policy if exists "Owners can update maintenance reports for their property" on public.maintenance_reports;
create policy "Owners can update maintenance reports for their property"
  on public.maintenance_reports for update to authenticated
  using (
    exists (
      select 1 from public.properties
      where properties.id = maintenance_reports.property_id
        and properties.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.properties
      where properties.id = maintenance_reports.property_id
        and properties.owner_id = (select auth.uid())
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'maintenance-report-photos',
  'maintenance-report-photos',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Residents upload maintenance report photos" on storage.objects;
create policy "Residents upload maintenance report photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'maintenance-report-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Residents and owners read maintenance report photos" on storage.objects;
create policy "Residents and owners read maintenance report photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'maintenance-report-photos'
    and exists (
      select 1
      from public.maintenance_reports report
      where report.attachment_path = storage.objects.name
        and (
          report.resident_id = (select auth.uid())
          or exists (
            select 1
            from public.properties property
            where property.id = report.property_id
              and property.owner_id = (select auth.uid())
          )
        )
    )
  );

drop policy if exists "Residents clean up unlinked maintenance report photos" on storage.objects;
create policy "Residents clean up unlinked maintenance report photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'maintenance-report-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (
      select 1
      from public.maintenance_reports report
      where report.attachment_path = storage.objects.name
        and report.resident_id = (select auth.uid())
    )
  );

drop policy if exists "Authenticated users can read announcements" on public.announcements;
create policy "Authenticated users can read announcements"
  on public.announcements for select to authenticated
  using (
    property_id is null
    or exists (
      select 1 from public.users
      where users.id = (select auth.uid())
        and users.property_id = announcements.property_id
    )
    or exists (
      select 1 from public.properties
      where properties.id = announcements.property_id
        and properties.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can publish announcements" on public.announcements;
create policy "Owners can publish announcements"
  on public.announcements for insert to authenticated
  with check (
    property_id is not null
    and exists (
      select 1 from public.properties
      where properties.id = announcements.property_id
        and properties.owner_id = (select auth.uid())
    )
    and exists (
      select 1 from public.users
      where users.id = (select auth.uid()) and users.role = 'pemilik'
    )
  );

drop policy if exists "Residents can publish announcements to their property" on public.announcements;
create policy "Residents can publish announcements to their property"
  on public.announcements for insert to authenticated
  with check (
    property_id is not null
    and exists (
      select 1 from public.users
      where users.id = (select auth.uid())
        and users.role = 'penghuni'
        and users.property_id = announcements.property_id
    )
  );

drop policy if exists "Owners can delete announcements in their property" on public.announcements;
create policy "Owners can delete announcements in their property"
  on public.announcements for delete to authenticated
  using (
    property_id is not null
    and exists (
      select 1 from public.properties
      where properties.id = announcements.property_id
        and properties.owner_id = (select auth.uid())
    )
    and exists (
      select 1 from public.users
      where users.id = (select auth.uid()) and users.role = 'pemilik'
    )
  );

drop policy if exists "Residents can delete their own announcements" on public.announcements;
create policy "Residents can delete their own announcements"
  on public.announcements for delete to authenticated
  using (
    created_by = (select auth.uid())
    and property_id is not null
    and exists (
      select 1 from public.users
      where users.id = (select auth.uid())
        and users.role = 'penghuni'
        and users.property_id = announcements.property_id
    )
  );

-- Kebijakan pemilik untuk mengirim tagihan dan memverifikasi pembayaran.
-- Fitur penagihan pemilik untuk penghuni pada properti yang sama.
grant select, insert, update on public.invoices to authenticated;
grant select, insert on public.payment_confirmations to authenticated;

create index if not exists invoices_resident_due_date_idx
  on public.invoices (resident_id, due_date desc);
create index if not exists payment_confirmations_invoice_idx
  on public.payment_confirmations (invoice_id, submitted_at desc);

drop policy if exists "Owners can read invoices for their residents" on public.invoices;
create policy "Owners can read invoices for their residents"
  on public.invoices for select to authenticated
  using (
    exists (
      select 1
      from public.resident_details
      join public.properties on properties.id = resident_details.property_id
      where resident_details.id = invoices.resident_id
        and properties.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can create invoices for their residents" on public.invoices;
create policy "Owners can create invoices for their residents"
  on public.invoices for insert to authenticated
  with check (
    exists (
      select 1 from public.users
      where users.id = (select auth.uid()) and users.role = 'pemilik'
    )
    and exists (
      select 1
      from public.resident_details
      join public.properties on properties.id = resident_details.property_id
      where resident_details.id = invoices.resident_id
        and properties.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can update invoices for their residents" on public.invoices;
create policy "Owners can update invoices for their residents"
  on public.invoices for update to authenticated
  using (
    exists (
      select 1
      from public.resident_details
      join public.properties on properties.id = resident_details.property_id
      where resident_details.id = invoices.resident_id
        and properties.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.resident_details
      join public.properties on properties.id = resident_details.property_id
      where resident_details.id = invoices.resident_id
        and properties.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can read payment confirmations for their residents" on public.payment_confirmations;
create policy "Owners can read payment confirmations for their residents"
  on public.payment_confirmations for select to authenticated
  using (
    exists (
      select 1
      from public.invoices
      join public.resident_details on resident_details.id = invoices.resident_id
      join public.properties on properties.id = resident_details.property_id
      where invoices.id = payment_confirmations.invoice_id
        and properties.owner_id = (select auth.uid())
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-photos',
  'profile-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Residents upload their profile photos" on storage.objects;
create policy "Residents upload their profile photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Residents read their profile photos" on storage.objects;
create policy "Residents read their profile photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Residents replace their profile photos" on storage.objects;
create policy "Residents replace their profile photos"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-proofs',
  'payment-proofs',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Residents upload payment proofs" on storage.objects;
create policy "Residents upload payment proofs"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Residents and owners read payment proofs" on storage.objects;
create policy "Residents and owners read payment proofs"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1
        from public.payment_confirmations confirmation
        join public.resident_details resident on resident.id = confirmation.resident_id
        join public.properties property on property.id = resident.property_id
        where confirmation.proof_path = storage.objects.name
          and property.owner_id = (select auth.uid())
      )
    )
  );

drop policy if exists "Residents clean up unlinked payment proofs" on storage.objects;
create policy "Residents clean up unlinked payment proofs"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (
      select 1
      from public.payment_confirmations confirmation
      where confirmation.proof_path = storage.objects.name
        and confirmation.resident_id = (select auth.uid())
    )
  );

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists touch_maintenance_reports_updated_at on public.maintenance_reports;
create trigger touch_maintenance_reports_updated_at
  before update on public.maintenance_reports
  for each row
  execute function public.touch_updated_at();

drop trigger if exists touch_announcements_updated_at on public.announcements;
create trigger touch_announcements_updated_at
  before update on public.announcements
  for each row
  execute function public.touch_updated_at();

drop trigger if exists touch_invoice_updated_at on public.invoices;
create trigger touch_invoice_updated_at
  before update on public.invoices
  for each row
  execute function public.touch_updated_at();

do $$
declare
  target_table text;
  realtime_tables text[] := array[
    'announcements',
    'maintenance_reports',
    'invoices',
    'payment_confirmations',
    'chat_messages'
  ];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;

  foreach target_table in array realtime_tables
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = target_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', target_table);
    end if;
  end loop;
end;
$$;

-- ============================================================================
-- Penyelarasan pendaftaran penghuni (lihat migrations/20261219_fix_resident_signup.sql)
-- ============================================================================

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

-- ============================================================================
-- Pemulihan akun pemilik & properti (lihat migrations/20261219_restore_owner_data.sql)
-- ============================================================================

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


-- ============================================================================
-- Verifikasi pendaftaran penghuni baru & penghapusan akun (20261220)
-- ============================================================================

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
