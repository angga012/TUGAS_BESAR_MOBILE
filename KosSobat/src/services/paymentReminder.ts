import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { notifyAppEvent } from './notification';
import { getSupabase } from './supabase';

export type ReminderResident = {
  id: string;
  full_name: string;
  room: string | null;
  floor: string | null;
};

export type ReminderInvoice = {
  id: string;
  resident_id: string;
  period: string;
  total: number;
  due_date: string;
  status: 'unpaid' | 'pending' | 'paid';
  created_at?: string;
  updated_at?: string | null;
};

export function sortInvoicesByLatestActivity<T extends Pick<ReminderInvoice, 'created_at' | 'updated_at'>>(
  invoices: T[],
): T[] {
  return [...invoices].sort((a, b) => {
    const aTimestamp = Date.parse(a.updated_at || a.created_at || '');
    const bTimestamp = Date.parse(b.updated_at || b.created_at || '');
    return bTimestamp - aTimestamp;
  });
}

export type UnpaidResidentStatus = 'belum_ditagih' | 'belum_bayar';

export type UnpaidResidentReminder = {
  resident: ReminderResident;
  status: UnpaidResidentStatus;
  invoiceId?: string;
  period?: string;
  total?: number;
  dueDate?: string;
};

const INDONESIAN_MONTHS = [
  'januari',
  'februari',
  'maret',
  'april',
  'mei',
  'juni',
  'juli',
  'agustus',
  'september',
  'oktober',
  'november',
  'desember',
];

const INDONESIAN_MONTH_LABELS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const REMINDER_STORAGE_PREFIX = 'kossobat:owner-unpaid-reminder:';

export function getCurrentMonthContext(now = new Date()) {
  const year = now.getFullYear();
  const monthIndex = now.getMonth();
  const monthNumber = String(monthIndex + 1).padStart(2, '0');
  const dayNumber = String(now.getDate()).padStart(2, '0');
  return {
    year,
    monthIndex,
    monthKey: `${year}-${monthNumber}`,
    monthNameLower: INDONESIAN_MONTHS[monthIndex],
    monthLabel: `${INDONESIAN_MONTH_LABELS[monthIndex]} ${year}`,
    todayDate: `${year}-${monthNumber}-${dayNumber}`,
  };
}

export function isInvoiceForMonth(invoice: Pick<ReminderInvoice, 'due_date' | 'period'>, now = new Date()): boolean {
  const { year, monthKey, monthNameLower } = getCurrentMonthContext(now);
  if (typeof invoice.due_date === 'string' && invoice.due_date.startsWith(monthKey)) return true;
  const periodLower = (invoice.period ?? '').toLowerCase();
  return periodLower.includes(monthNameLower) && periodLower.includes(String(year));
}

export function findUnpaidResidentsForMonth(
  residents: ReminderResident[],
  invoices: ReminderInvoice[],
  pendingInvoiceIds: Set<string>,
  now = new Date(),
): UnpaidResidentReminder[] {
  const reminders: UnpaidResidentReminder[] = [];

  for (const resident of residents) {
    const monthlyInvoices = invoices.filter(
      (invoice) => invoice.resident_id === resident.id && isInvoiceForMonth(invoice, now),
    );

    if (monthlyInvoices.length === 0) {
      reminders.push({ resident, status: 'belum_ditagih' });
      continue;
    }

    const hasPaid = monthlyInvoices.some((invoice) => invoice.status === 'paid');
    if (hasPaid) continue;

    const hasPendingVerification = monthlyInvoices.some(
      (invoice) => invoice.status === 'pending' || pendingInvoiceIds.has(invoice.id),
    );
    if (hasPendingVerification) continue;

    const unpaidInvoice = monthlyInvoices.find((invoice) => invoice.status === 'unpaid') ?? monthlyInvoices[0];
    reminders.push({
      resident,
      status: 'belum_bayar',
      invoiceId: unpaidInvoice.id,
      period: unpaidInvoice.period,
      total: unpaidInvoice.total,
      dueDate: unpaidInvoice.due_date,
    });
  }

  return reminders;
}

export async function notifyOwnerUnpaidResidentsOncePerDay(
  reminders: UnpaidResidentReminder[],
  now = new Date(),
): Promise<boolean> {
  if (Platform.OS === 'web' || reminders.length === 0) return false;

  try {
    const { monthKey, monthLabel, todayDate } = getCurrentMonthContext(now);
    const storageKey = `${REMINDER_STORAGE_PREFIX}${monthKey}:${todayDate}`;
    const alreadySent = await AsyncStorage.getItem(storageKey);
    if (alreadySent) return false;

    const { status: currentPermission } = await Notifications.getPermissionsAsync();
    const finalStatus = currentPermission === 'granted'
      ? currentPermission
      : (await Notifications.requestPermissionsAsync()).status;
    if (finalStatus !== 'granted') return false;

    const names = reminders.slice(0, 3).map((item) => item.resident.full_name).join(', ');
    const more = reminders.length > 3 ? ` +${reminders.length - 3} lainnya` : '';

    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Pengingat Pembayaran ${monthLabel}`,
        body: `${reminders.length} penghuni belum bayar bulan ini (${names}${more}). Segera kirim info/tagihan.`,
        data: { route: '/owner-payments' },
      },
      trigger: null,
    });
    await AsyncStorage.setItem(storageKey, new Date().toISOString());
    return true;
  } catch (error) {
    console.warn('Pengingat lokal pembayaran gagal dijadwalkan:', error);
    return false;
  }
}

export async function sendPaymentReminderToResident(
  ownerId: string,
  reminder: UnpaidResidentReminder,
  monthLabel: string,
): Promise<void> {
  const supabase = getSupabase();
  const amountText = typeof reminder.total === 'number'
    ? ` sebesar Rp ${reminder.total.toLocaleString('id-ID')}`
    : '';
  const dueText = reminder.dueDate
    ? ` (jatuh tempo ${new Date(`${reminder.dueDate}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })})`
    : '';
  const message = `Halo ${reminder.resident.full_name}, pengingat pembayaran kos bulan ${reminder.period || monthLabel}${amountText}${dueText}. Silakan upload bukti pembayaran di menu Pembayaran KosSobat.`;

  const { error: chatError } = await supabase.from('chat_messages').insert({
    sender_id: ownerId,
    recipient_id: reminder.resident.id,
    content: message,
  });
  if (chatError) throw chatError;

  if (reminder.invoiceId) {
    void notifyAppEvent('invoice_created', reminder.invoiceId);
  }
}

