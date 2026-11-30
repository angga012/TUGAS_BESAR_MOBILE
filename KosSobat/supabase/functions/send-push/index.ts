import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return json({ error: 'Metode tidak didukung.' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authorization = request.headers.get('Authorization');
  if (!authorization) return json({ error: 'Sesi tidak tersedia.' }, 401);
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: auth, error: authError } = await userClient.auth.getUser();
  if (authError || !auth.user) return json({ error: 'Sesi tidak valid.' }, 401);
  const db = createClient(url, serviceKey);
  const body = await request.json().catch(() => null) as { event?: string; recordId?: string } | null;
  if (!body?.recordId) return json({ error: 'ID data tidak tersedia.' }, 400);

  let recipients: string[] = [];
  let title = '';
  let message = '';
  let route = '';
  const senderId = auth.user.id;

  if (body.event === 'report_created') {
    const { data: report } = await db.from('maintenance_reports').select('id, title, property_id, resident_id').eq('id', body.recordId).maybeSingle();
    if (!report || report.resident_id !== senderId) return json({ error: 'Laporan tidak ditemukan atau tidak diizinkan.' }, 403);
    const { data: property } = await db.from('properties').select('owner_id').eq('id', report.property_id).maybeSingle();
    if (!property) return json({ error: 'Properti tidak ditemukan.' }, 404);
    recipients = [property.owner_id]; title = 'Laporan penghuni baru'; message = report.title; route = '/owner-reports';
  } else if (body.event === 'report_status') {
    const { data: report } = await db.from('maintenance_reports').select('id, status, title, property_id, resident_id').eq('id', body.recordId).maybeSingle();
    const { data: property } = report ? await db.from('properties').select('owner_id').eq('id', report.property_id).maybeSingle() : { data: null };
    if (!report || !property || property.owner_id !== senderId) return json({ error: 'Perubahan laporan tidak diizinkan.' }, 403);
    recipients = [report.resident_id]; title = 'Status laporan diperbarui'; message = report.title + ': ' + report.status; route = '/complaint';
  } else if (body.event === 'invoice_created') {
    const { data: invoice } = await db.from('invoices').select('id, period, resident_id').eq('id', body.recordId).maybeSingle();
    const { data: resident } = invoice ? await db.from('resident_details').select('property_id').eq('id', invoice.resident_id).maybeSingle() : { data: null };
    const { data: property } = resident ? await db.from('properties').select('owner_id').eq('id', resident.property_id).maybeSingle() : { data: null };
    if (!invoice || !property || property.owner_id !== senderId) return json({ error: 'Pembuatan tagihan tidak diizinkan.' }, 403);
    recipients = [invoice.resident_id]; title = 'Tagihan baru'; message = 'Tagihan periode ' + invoice.period + ' telah diterbitkan.'; route = '/payment';
  } else if (body.event === 'payment_confirmation') {
    const { data: confirmation } = await db.from('payment_confirmations').select('id, invoice_id, resident_id').eq('id', body.recordId).maybeSingle();
    const { data: invoice } = confirmation ? await db.from('invoices').select('id, resident_id').eq('id', confirmation.invoice_id).maybeSingle() : { data: null };
    const { data: resident } = confirmation ? await db.from('resident_details').select('property_id').eq('id', confirmation.resident_id).maybeSingle() : { data: null };
    const { data: property } = resident ? await db.from('properties').select('owner_id').eq('id', resident.property_id).maybeSingle() : { data: null };
    if (!confirmation || !invoice || !property || confirmation.resident_id !== senderId || invoice.resident_id !== senderId) return json({ error: 'Konfirmasi pembayaran tidak diizinkan.' }, 403);
    recipients = [property.owner_id]; title = 'Konfirmasi pembayaran'; message = 'Penghuni mengirim konfirmasi pembayaran.'; route = '/owner-payments';
  } else if (body.event === 'announcement_created') {
    const { data: announcement } = await db.from('announcements').select('id, title, content, property_id').eq('id', body.recordId).maybeSingle();
    const { data: property } = announcement?.property_id ? await db.from('properties').select('owner_id').eq('id', announcement.property_id).maybeSingle() : { data: null };
    if (!announcement || !property || property.owner_id !== senderId) return json({ error: 'Penerbitan pengumuman tidak diizinkan.' }, 403);
    const { data: residents } = await db.from('resident_details').select('id').eq('property_id', announcement.property_id);
    recipients = (residents ?? []).map((resident) => resident.id);
    title = announcement.title; message = announcement.content.slice(0, 180); route = '/announcements';
  } else {
    return json({ error: 'Jenis notifikasi tidak dikenal.' }, 400);
  }

  recipients = [...new Set(recipients)].filter((id) => id !== senderId);
  if (!recipients.length) return json({ sent: 0 });
  const { data: devices, error: tokenError } = await db.from('device_push_tokens').select('expo_push_token').in('user_id', recipients);
  if (tokenError) return json({ error: 'Token perangkat tidak dapat dibaca.' }, 500);
  const messages = (devices ?? []).map(({ expo_push_token }) => ({ to: expo_push_token, sound: 'default', title, body: message, data: { route, event: body.event } }));
  let sent = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const response = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(messages.slice(i, i + 100)) });
    if (response.ok) sent += Math.min(100, messages.length - i);
  }
  return json({ sent });
});