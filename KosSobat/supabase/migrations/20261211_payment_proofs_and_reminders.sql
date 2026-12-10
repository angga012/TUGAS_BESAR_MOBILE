-- Tambah kolom bukti pembayaran pada payment_confirmations dan bucket private payment-proofs.
alter table public.payment_confirmations
  add column if not exists proof_path text;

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

