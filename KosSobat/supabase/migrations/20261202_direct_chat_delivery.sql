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
        join public.users recipient on recipient.id = chat_messages.recipient_id
        where sender.id = (select auth.uid())
          and (
            (sender.role = 'penghuni' and recipient.role in ('penghuni', 'pemilik'))
            or (sender.role = 'pemilik' and recipient.role = 'penghuni')
          )
      )
    )
  );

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
