import AsyncStorage from '@react-native-async-storage/async-storage';
import { getSupabase } from './supabase';
import { isAllowedOwnerEmail } from './supabaseAuth';
import {
  findUnpaidResidentsForMonth,
  getCurrentMonthContext,
  type ReminderInvoice,
  type ReminderResident,
} from './paymentReminder';

export type OwnerNotice = {
  id: string;
  kind: 'laporan' | 'pembayaran' | 'pengingat';
  title: string;
  content: string;
  created_at: string;
  route: '/owner-reports' | '/owner-payments';
};

export type ResidentNotificationItem = {
  id: string;
  kind: 'pengumuman' | 'laporan' | 'pengingat' | 'tagihan';
  category: 'penting' | 'agenda' | 'info' | 'laporan' | 'pengingat' | 'tagihan';
  title: string;
  content: string;
  created_at: string;
  manager_note?: string | null;
  reportId?: string;
  route?: '/complaint' | '/payment';
};

export type NotificationFeedResult = {
  userId: string;
  isOwner: boolean;
  ownerNotices: OwnerNotice[];
  residentItems: ResidentNotificationItem[];
  latestTimestamp: number;
};

const LAST_SEEN_KEY_PREFIX = 'kossobat:notifications:last-seen:';
const FETCH_TIMEOUT_MS = 12000;

async function withTimeout<T>(promise: PromiseLike<T>, ms = FETCH_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Koneksi lambat atau timeout. Silakan coba lagi.')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function getLastSeenNotificationAt(userId: string): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(`${LAST_SEEN_KEY_PREFIX}${userId}`);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export async function markNotificationsAsSeen(userId: string, timestamp: number): Promise<void> {
  try {
    const safeTimestamp = Math.max(timestamp, Date.now());
    await AsyncStorage.setItem(`${LAST_SEEN_KEY_PREFIX}${userId}`, String(safeTimestamp));
  } catch {
    // Ignore storage write errors
  }
}

export function countUnreadNotifications(timestamps: string[], lastSeenAt: number): number {
  let count = 0;
  for (const value of timestamps) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed > lastSeenAt) {
      count += 1;
    }
  }
  return count;
}

export async function fetchNotificationFeed(): Promise<NotificationFeedResult> {
  const supabase = getSupabase();
  const { data: sessionData } = await supabase.auth.getSession();
  let user = sessionData.session?.user ?? null;
  if (!user) {
    const { data: authData, error: authError } = await withTimeout(supabase.auth.getUser());
    if (authError) throw authError;
    user = authData.user;
  }
  if (!user) throw new Error('Silakan masuk kembali untuk melihat notifikasi.');

  const userId = user.id;
  const { data: profile, error: profileError } = await withTimeout(
    supabase
      .from('users')
      .select('role, property_id')
      .eq('id', userId)
      .maybeSingle(),
  );
  if (profileError) throw profileError;

  if (profile?.role === 'pemilik') {
    if (!isAllowedOwnerEmail(user.email)) {
      await supabase.auth.signOut();
      throw new Error('Akses ditolak. Hanya 1 akun pemilik utama yang diizinkan.');
    }

    let propertyId = profile.property_id;
    if (!propertyId) {
      const { data: property, error: propertyError } = await supabase
        .from('properties')
        .select('id')
        .eq('owner_id', userId)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (propertyError) throw propertyError;
      propertyId = property?.id ?? null;
    }
    if (!propertyId) throw new Error('Properti kos belum terhubung dengan akun pemilik.');

    const { data: residents, error: residentsError } = await supabase
      .from('resident_details')
      .select('id, full_name, room')
      .eq('property_id', propertyId);
    if (residentsError) throw residentsError;

    const residentList = (residents ?? []) as ReminderResident[];
    const names = Object.fromEntries(residentList.map((resident) => [resident.id, resident.full_name]));
    const residentIds = Object.keys(names);
    if (!residentIds.length) {
      return { userId, isOwner: true, ownerNotices: [], residentItems: [], latestTimestamp: 0 };
    }

    const [reportsResult, invoicesResult] = await withTimeout(Promise.all([
      supabase
        .from('maintenance_reports')
        .select('id, resident_id, title, description, created_at')
        .eq('property_id', propertyId)
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .from('invoices')
        .select('id, resident_id, period, total, due_date, status')
        .in('resident_id', residentIds)
        .limit(100),
    ]));
    if (reportsResult.error) throw reportsResult.error;
    if (invoicesResult.error) throw invoicesResult.error;

    const invoices = (invoicesResult.data ?? []) as ReminderInvoice[];
    const invoiceIds = invoices.map((invoice) => invoice.id);
    const confirmationsResult = invoiceIds.length
      ? await withTimeout(
        supabase
          .from('payment_confirmations')
          .select('id, invoice_id, resident_id, submitted_at')
          .in('invoice_id', invoiceIds)
          .order('submitted_at', { ascending: false })
          .limit(30),
      )
      : { data: [], error: null };
    if (confirmationsResult.error) throw confirmationsResult.error;

    const pendingIds = new Set((confirmationsResult.data ?? []).map((item) => item.invoice_id));
    const { monthLabel } = getCurrentMonthContext();
    const reminderTimestamp = new Date().toISOString();
    const reminderNotices: OwnerNotice[] = findUnpaidResidentsForMonth(
      residentList,
      invoices,
      pendingIds,
    ).map((item) => ({
      id: 'reminder-' + item.resident.id,
      kind: 'pengingat',
      title: `Pengingat tagihan: ${item.resident.full_name}${item.resident.room ? ` (Kamar ${item.resident.room})` : ''}`,
      content: item.status === 'belum_ditagih'
        ? `Belum dibuatkan tagihan bulan ${monthLabel}. Ketuk untuk menerbitkan tagihan.`
        : `Tagihan bulan ${item.period || monthLabel} belum dibayar. Ketuk untuk mengingatkan penghuni.`,
      created_at: reminderTimestamp,
      route: '/owner-payments',
    }));

    const periods = Object.fromEntries(invoices.map((invoice) => [invoice.id, invoice.period]));
    const reportNotices: OwnerNotice[] = (reportsResult.data ?? []).map((report) => ({
      id: 'report-' + report.id,
      kind: 'laporan',
      title: 'Laporan kerusakan: ' + report.title,
      content: (names[report.resident_id] ?? 'Penghuni') + ' mengirim laporan. ' + report.description,
      created_at: report.created_at,
      route: '/owner-reports',
    }));
    const paymentNotices: OwnerNotice[] = (confirmationsResult.data ?? []).map((confirmation) => ({
      id: 'payment-' + confirmation.id,
      kind: 'pembayaran',
      title: 'Konfirmasi pembayaran',
      content: (names[confirmation.resident_id] ?? 'Penghuni') + ' mengirim bukti/konfirmasi untuk tagihan ' + (periods[confirmation.invoice_id] ?? '') + '.',
      created_at: confirmation.submitted_at,
      route: '/owner-payments',
    }));

    const sortedEvents = [...reportNotices, ...paymentNotices].sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
    );
    const ownerNotices = [...reminderNotices, ...sortedEvents];
    const latestTimestamp = sortedEvents.reduce((max, item) => Math.max(max, Date.parse(item.created_at) || 0), 0);

    return { userId, isOwner: true, ownerNotices, residentItems: [], latestTimestamp };
  }

  const propertyId = profile?.property_id ?? null;

  const buildAnnouncementQuery = (columns: string) => {
    const baseQuery = supabase
      .from('announcements')
      .select(columns)
      .order('published_at', { ascending: false })
      .limit(20);
    return propertyId
      ? baseQuery.or('property_id.is.null,property_id.eq.' + propertyId)
      : baseQuery.is('property_id', null);
  };

  const announcementsPromise = (async () => {
    const primary = await buildAnnouncementQuery(
      'id, category, title, content, published_at, updated_at, manager_note',
    );
    if (!primary.error) return primary;
    const msg = primary.error.message?.toLowerCase() ?? '';
    if (primary.error.code === '42703' || msg.includes('updated_at')) {
      return buildAnnouncementQuery(
        'id, category, title, content, published_at, manager_note',
      );
    }
    return primary;
  })();

  const reportsPromise = propertyId
    ? supabase
      .from('maintenance_reports')
      .select('id, resident_id, title, description, status, created_at')
      .eq('property_id', propertyId)
      .neq('resident_id', userId)
      .order('created_at', { ascending: false })
      .limit(20)
    : Promise.resolve({ data: [], error: null });

  const remindersPromise = supabase
    .from('chat_messages')
    .select('id, content, created_at')
    .eq('recipient_id', userId)
    .ilike('content', '%pengingat pembayaran kos%')
    .order('created_at', { ascending: false })
    .limit(20);

  const invoicesPromise = supabase
    .from('invoices')
    .select('id, period, total, status, created_at')
    .eq('resident_id', userId)
    .order('created_at', { ascending: false })
    .limit(10);

  const [announcementResult, reportsResult, remindersResult, invoicesResult] = await withTimeout(Promise.all([
    announcementsPromise,
    reportsPromise,
    remindersPromise,
    invoicesPromise,
  ]));
  if (announcementResult.error) throw announcementResult.error;
  if (reportsResult.error) throw reportsResult.error;
  if (remindersResult.error) throw remindersResult.error;
  if (invoicesResult.error) throw invoicesResult.error;

  const statusLabel = (status: 'baru' | 'diproses' | 'selesai') =>
    status === 'baru' ? 'Baru' : status === 'diproses' ? 'Sedang diproses' : 'Selesai';

  type AnnouncementRow = {
    id: string;
    category: 'penting' | 'agenda' | 'info';
    title: string;
    content: string;
    published_at: string;
    updated_at?: string | null;
    manager_note: string | null;
  };

  const announcementItems: ResidentNotificationItem[] = ((announcementResult.data ?? []) as unknown as AnnouncementRow[]).map((item) => ({
    id: 'announcement-' + item.id + '-' + (item.updated_at || item.published_at),
    kind: 'pengumuman',
    category: item.category,
    title: item.title,
    content: item.content,
    created_at: item.updated_at || item.published_at,
    manager_note: item.manager_note,
  }));

  type ReportRow = {
    id: string;
    resident_id?: string | null;
    title: string;
    description: string;
    status: 'baru' | 'diproses' | 'selesai';
    created_at: string;
    updated_at?: string | null;
  };

  const reportItems: ResidentNotificationItem[] = ((reportsResult.data ?? []) as unknown as ReportRow[])
    .filter((report) => !(report.status === 'baru' && report.resident_id === userId))
    .map((report) => ({
      id: 'report-' + report.id + '-' + report.status,
      kind: 'laporan',
      category: 'laporan',
      title: 'Laporan kerusakan: ' + report.title,
      content: `${report.description}\nStatus: ${statusLabel(report.status)}`,
      created_at: report.updated_at || report.created_at,
      reportId: report.id,
      route: '/complaint',
    }));

  const reminderItems: ResidentNotificationItem[] = (remindersResult.data ?? []).map((reminder) => ({
    id: 'reminder-' + reminder.id,
    kind: 'pengingat',
    category: 'pengingat',
    title: 'Pengingat Pembayaran Kos',
    content: reminder.content,
    created_at: reminder.created_at,
    route: '/payment',
  }));

  const invoiceItems: ResidentNotificationItem[] = (invoicesResult.data ?? []).map((invoice) => ({
    id: 'invoice-' + invoice.id,
    kind: 'tagihan',
    category: 'tagihan',
    title: `Tagihan ${invoice.period}`,
    content: `Tagihan sebesar Rp ${Number(invoice.total || 0).toLocaleString('id-ID')} (${invoice.status === 'paid' ? 'Lunas' : invoice.status === 'pending' ? 'Menunggu verifikasi' : 'Belum dibayar'}).`,
    created_at: invoice.created_at,
    route: '/payment',
  }));

  const residentItems = [
    ...announcementItems,
    ...reportItems,
    ...reminderItems,
    ...invoiceItems,
  ].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const latestTimestamp = residentItems.reduce(
    (max, item) => Math.max(max, Date.parse(item.created_at) || 0),
    0,
  );

  return { userId, isOwner: false, ownerNotices: [], residentItems, latestTimestamp };
}
