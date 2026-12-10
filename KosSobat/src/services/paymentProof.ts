import { getSupabase } from './supabase';

export const PAYMENT_PROOFS_BUCKET = 'payment-proofs';
const MAX_PAYMENT_PROOF_SIZE = 10 * 1024 * 1024;

export type PaymentProofPhoto = {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
};

export function paymentProofErrorMessage(error: unknown, fallback = 'Operasi bukti pembayaran gagal.'): string {
  const details = (error ?? {}) as { message?: string };
  const message = details.message ?? (error instanceof Error ? error.message : '');
  if (/proof_path|payment-proofs|bucket not found|storage\.objects/i.test(message)) {
    return 'Fitur bukti pembayaran belum aktif di Supabase. Jalankan file supabase/migrations/20261211_payment_proofs_and_reminders.sql di SQL Editor, lalu muat ulang.';
  }
  return message || fallback;
}

export async function uploadPaymentProof(userId: string, proof: PaymentProofPhoto): Promise<string> {
  const response = await fetch(proof.uri);
  if (!response.ok) throw new Error('Foto bukti pembayaran tidak dapat dibaca dari perangkat.');
  const file = await response.blob();
  if (file.size > MAX_PAYMENT_PROOF_SIZE) {
    throw new Error('Ukuran foto bukti pembayaran maksimal 10 MB.');
  }
  const contentType = proof.mimeType ?? file.type ?? 'image/jpeg';
  if (!contentType.startsWith('image/')) {
    throw new Error('Bukti pembayaran harus berupa file gambar.');
  }
  const extension = (contentType.split('/')[1] ?? 'jpeg').split(';')[0].replace(/[^a-z0-9]/gi, '') || 'jpg';
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;
  const { error: uploadError } = await getSupabase().storage
    .from(PAYMENT_PROOFS_BUCKET)
    .upload(path, file, { contentType, upsert: false });
  if (uploadError) throw uploadError;
  return path;
}

export async function removePaymentProof(path: string): Promise<string | null> {
  try {
    const { error } = await getSupabase().storage.from(PAYMENT_PROOFS_BUCKET).remove([path]);
    return error ? error.message : null;
  } catch (error) {
    return error instanceof Error ? error.message : 'kesalahan tidak diketahui';
  }
}

export async function createPaymentProofSignedUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  try {
    const { data, error } = await getSupabase().storage
      .from(PAYMENT_PROOFS_BUCKET)
      .createSignedUrl(path, 60 * 60);
    if (error) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

