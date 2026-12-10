/**
 * kostService.ts
 * Layer service khusus untuk mengelola permintaan data aplikasi KosSobat.
 * Mengambil data dashboard dari Supabase.
 */

import { DashboardData } from '../types/api';
import { getSupabase } from './supabase';
import { notifyAppEvent } from './notification';
import { isNetworkError, queuePaymentConfirmation } from './offlineStorage';
import { paymentProofErrorMessage, removePaymentProof, uploadPaymentProof, type PaymentProofPhoto } from './paymentProof';

/**
 * Mengambil data ringkasan dashboard penghuni.
 * Mengambil data aktual tanpa data contoh bawaan.
 */
export async function getDashboardData(): Promise<DashboardData> {
  const supabase = getSupabase();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error('Silakan masuk untuk melihat data dashboard.');

  const [profileResult, invoiceResult, announcementResult] = await Promise.all([
    supabase.from('users').select('id, full_name, room, boarding_house_name, property_id').eq('id', authData.user.id).single(),
    supabase.from('invoices').select('id, period, total, due_date, status, description').eq('resident_id', authData.user.id).order('due_date', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('announcements').select('id, category, title, content, published_at, manager_note').order('published_at', { ascending: false }).limit(10),
  ]);

  if (profileResult.error) throw profileResult.error;
  if (invoiceResult.error) throw invoiceResult.error;
  if (announcementResult.error) throw announcementResult.error;
  if (!profileResult.data) throw new Error('Profil akun belum tersedia di tabel profiles.');

  const reportResult = profileResult.data.property_id
    ? await supabase
        .from('maintenance_reports')
        .select('id, title, status, created_at')
        .eq('property_id', profileResult.data.property_id)
        .neq('resident_id', authData.user.id)
        .order('created_at', { ascending: false })
        .limit(10)
    : { data: [], error: null };

  if (reportResult.error) throw reportResult.error;

  const invoice = invoiceResult.data;
  const dueDate = invoice?.due_date ? new Date(invoice.due_date) : null;
  const mappedStatus = invoice?.status === 'paid' ? 'lunas' : invoice?.status === 'pending' ? 'menunggu_verifikasi' : 'belum_bayar';
  const reportStatusText = (status: 'baru' | 'diproses' | 'selesai') =>
    status === 'baru' ? 'Baru' : status === 'diproses' ? 'Sedang diproses' : 'Selesai';
  const dashboardNotices = [
    ...(announcementResult.data ?? []).map((announcement) => ({
      id: announcement.id,
      category: announcement.category,
      title: announcement.title,
      content: announcement.content,
      published_at: announcement.published_at,
      manager_note: announcement.manager_note,
    })),
    ...(reportResult.data ?? []).map((report) => ({
      id: 'report-' + report.id,
      category: 'laporan' as const,
      title: 'Laporan kerusakan: ' + report.title,
      content: 'Status laporan: ' + reportStatusText(report.status),
      published_at: report.created_at,
      manager_note: null,
    })),
  ]
    .sort((first, second) => Date.parse(second.published_at) - Date.parse(first.published_at))
    .slice(0, 10);

  return {
    penghuni: {
      id: profileResult.data.id,
      nama: profileResult.data.full_name,
      kamar: profileResult.data.room ?? '-',
      namaKos: profileResult.data.boarding_house_name ?? '-',
    },
    tagihanTerkini: {
      id: invoice?.id ?? '-',
      periode: invoice?.period ?? '-',
      total: invoice?.total ?? 0,
      jatuhTempo: dueDate ? dueDate.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-',
      sisaHari: dueDate ? Math.max(0, Math.ceil((dueDate.getTime() - Date.now()) / 86_400_000)) : 0,
      status: mappedStatus,
      keterangan: invoice?.description ?? '-',
    },
    pengumuman: dashboardNotices.map((notice) => ({
      id: notice.id,
      kategori: notice.category,
      judul: notice.title,
      konten: notice.content,
      tanggal: new Date(notice.published_at).toLocaleDateString('id-ID'),
      catatanPengelola: notice.manager_note ?? undefined,
    })),
  };
}

export async function submitPaymentConfirmation(
  invoiceId: string,
  paymentMethod: string,
  proof?: PaymentProofPhoto | null,
) {
  const supabase = getSupabase();
  const authResult = await (supabase.auth.getSession?.() ?? supabase.auth.getUser());
  const { data: authData, error: authError } = authResult;
  if (authError) throw authError;
  const user = authData && 'session' in authData
    ? authData.session?.user
    : (authData as { user?: { id: string } | null } | null)?.user;
  if (!user) throw new Error('Silakan masuk sebelum mengirim konfirmasi pembayaran.');

  const baseConfirmation = { invoice_id: invoiceId, resident_id: user.id, payment_method: paymentMethod };
  let uploadedProofPath: string | null = null;
  try {
    if (proof) {
      uploadedProofPath = await uploadPaymentProof(user.id, proof);
    }
    const payload = uploadedProofPath
      ? { ...baseConfirmation, proof_path: uploadedProofPath }
      : baseConfirmation;
    const { data: created, error } = await supabase.from('payment_confirmations').insert(payload).select('id').single();
    if (error) {
      if ((error as { code?: string }).code === '23505') {
        uploadedProofPath = null;
        return { success: true, queued: false, message: 'Konfirmasi pembayaran berhasil dikirim.' };
      }
      throw error;
    }
    uploadedProofPath = null;
    void notifyAppEvent('payment_confirmation', created.id);
    return { success: true, queued: false, message: 'Konfirmasi dan bukti pembayaran berhasil dikirim.' };
  } catch (error) {
    if (uploadedProofPath) {
      await removePaymentProof(uploadedProofPath);
    }
    if (!isNetworkError(error)) {
      throw new Error(paymentProofErrorMessage(error, 'Konfirmasi pembayaran gagal dikirim.'));
    }
    await queuePaymentConfirmation(proof ? { ...baseConfirmation, proof } : baseConfirmation);
    return { success: true, queued: true, message: 'Konfirmasi disimpan di perangkat dan menunggu koneksi.' };
  }
}
