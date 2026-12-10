import AsyncStorage from '@react-native-async-storage/async-storage';
import { getSupabase } from './supabase';
import { notifyAppEvent } from './notification';
import { removePaymentProof, uploadPaymentProof, type PaymentProofPhoto } from './paymentProof';

const CACHE_PREFIX = 'kossobat:cache:';
const PAYMENT_QUEUE_PREFIX = 'kossobat:queue:payment-confirmations:';

type CacheRecord<T> = { savedAt: string; data: T };
export type PendingPaymentConfirmation = {
  invoice_id: string;
  resident_id: string;
  payment_method: string;
  proof?: PaymentProofPhoto | null;
};

export async function readOfflineCache<T>(key: string): Promise<CacheRecord<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${key}`);
    return raw ? JSON.parse(raw) as CacheRecord<T> : null;
  } catch {
    return null;
  }
}

export async function writeOfflineCache<T>(key: string, data: T): Promise<void> {
  try {
    const record: CacheRecord<T> = { savedAt: new Date().toISOString(), data };
    await AsyncStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(record));
  } catch {
    // A storage failure must not hide data that was fetched successfully.
  }
}

export function isNetworkError(error: unknown): boolean {
  const details = (error ?? {}) as { message?: string; name?: string; status?: number };
  const message = `${details.name ?? ''} ${details.message ?? (error instanceof Error ? error.message : '')}`;
  return details.status === 0 || /network request failed|failed to fetch|fetch failed|networkerror|internet connection|offline|load failed/i.test(message);
}

async function readPendingPayments(userId: string): Promise<PendingPaymentConfirmation[]> {
  try {
    const raw = await AsyncStorage.getItem(`${PAYMENT_QUEUE_PREFIX}${userId}`);
    return raw ? JSON.parse(raw) as PendingPaymentConfirmation[] : [];
  } catch {
    return [];
  }
}

async function writePendingPayments(userId: string, payments: PendingPaymentConfirmation[]) {
  const key = `${PAYMENT_QUEUE_PREFIX}${userId}`;
  if (payments.length) await AsyncStorage.setItem(key, JSON.stringify(payments));
  else await AsyncStorage.removeItem(key);
}

export async function queuePaymentConfirmation(payment: PendingPaymentConfirmation) {
  const pending = await readPendingPayments(payment.resident_id);
  if (!pending.some((item) => item.invoice_id === payment.invoice_id)) pending.push(payment);
  await writePendingPayments(payment.resident_id, pending);
}

export async function getPendingPaymentInvoiceIds(userId: string): Promise<string[]> {
  return (await readPendingPayments(userId)).map((payment) => payment.invoice_id);
}

let paymentSyncTask: Promise<void> | null = null;

export function syncQueuedPaymentConfirmations(): Promise<void> {
  if (!paymentSyncTask) {
    paymentSyncTask = syncQueuedPayments().finally(() => { paymentSyncTask = null; });
  }
  return paymentSyncTask;
}

async function syncQueuedPayments(): Promise<void> {
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const user = data.session?.user;
  if (!user) return;

  const pending = await readPendingPayments(user.id);
  if (!pending.length) return;
  const remaining: PendingPaymentConfirmation[] = [];

  for (const [index, payment] of pending.entries()) {
    try {
      // Avoid duplicate confirmations if the server saved a request before the connection dropped.
      const { data: existing, error: lookupError } = await supabase.from('payment_confirmations')
        .select('id').eq('invoice_id', payment.invoice_id).eq('resident_id', user.id).limit(1);
      if (lookupError) throw lookupError;
      if (!existing?.length) {
        let uploadedProofPath: string | null = null;
        try {
          if (payment.proof) {
            uploadedProofPath = await uploadPaymentProof(user.id, payment.proof);
          }
          const payload = {
            invoice_id: payment.invoice_id,
            resident_id: payment.resident_id,
            payment_method: payment.payment_method,
            ...(uploadedProofPath ? { proof_path: uploadedProofPath } : {}),
          };
          const { data: created, error: insertError } = await supabase.from('payment_confirmations').insert(payload).select('id').single();
          if (insertError) {
            if ((insertError as { code?: string }).code !== '23505') throw insertError;
          } else {
            void notifyAppEvent('payment_confirmation', created.id);
          }
          uploadedProofPath = null;
        } catch (uploadOrInsertError) {
          if (uploadedProofPath) await removePaymentProof(uploadedProofPath);
          throw uploadOrInsertError;
        }
      }
    } catch (syncError) {
      remaining.push(payment);
      if (isNetworkError(syncError)) {
        remaining.push(...pending.slice(index + 1));
        break;
      }
      // Keep a rejected request in the queue so it can be retried after the issue is corrected.
      remaining.push(...pending.slice(index + 1));
      await writePendingPayments(user.id, remaining);
      throw syncError;
    }
  }

  await writePendingPayments(user.id, remaining);
}