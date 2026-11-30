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