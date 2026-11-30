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
  phone text,
  role text not null check (role in ('penghuni', 'pemilik')),
  activity_status text check (activity_status in ('mahasiswa', 'karyawan')),
  institution text,
  room text,
  floor text,
  boarding_house_name text,
  property_id uuid references public.properties(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Isi juga akun yang sudah terdaftar sebelum tabel users ditambahkan.
insert into public.users (
  id, email, full_name, phone, role, activity_status, institution,
  room, floor, boarding_house_name, property_id
)
select
  p.id,
  a.email,
  p.name,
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

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  resident_id uuid not null references public.profiles(id) on delete cascade,
  period text not null,
  total bigint not null check (total >= 0),
  due_date date not null,
  status text not null default 'unpaid' check (status in ('unpaid', 'pending', 'paid')),
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'info' check (category in ('penting', 'agenda', 'info')),
  title text not null,
  content text not null,
  published_at timestamptz not null default now(),
  manager_note text
);

create table if not exists public.payment_confirmations (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  resident_id uuid not null references public.profiles(id) on delete cascade,
  payment_method text not null,
  submitted_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.invoices enable row level security;
alter table public.announcements enable row level security;
alter table public.payment_confirmations enable row level security;
alter table public.properties enable row level security;
alter table public.property_rooms enable row level security;
alter table public.users enable row level security;
revoke all on public.users from anon, authenticated;
grant select (id, full_name, role, room, boarding_house_name, property_id) on public.users to authenticated;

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

-- Buat profil saat akun Auth baru dibuat, termasuk saat verifikasi email aktif.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_property_id uuid;
  room_data jsonb;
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
    id, email, full_name, phone, role, activity_status, institution,
    room, floor, boarding_house_name, property_id
  ) values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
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
drop policy if exists "Users can read their own user data" on public.users;
create policy "Users can read their own user data"
  on public.users for select to authenticated using ((select auth.uid()) is not null);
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
drop policy if exists "Owners can read their own properties" on public.properties;
create policy "Owners can read their own properties"
  on public.properties for select to authenticated using (owner_id = (select auth.uid()));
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
