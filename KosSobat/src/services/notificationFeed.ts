import AsyncStorage from '@react-native-async-storage/async-storage';
import { getSupabase } from './supabase';
import { isAllowedOwnerEmail } from './supabaseAuth';

export type OwnerNotice = {
  id: string;
  kind: 'laporan' | 'pembayaran';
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
const ANNOUNCEMENT_SNAPSHOTS_KEY_PREFIX = 'kossobat:announcements:snapshots:';
const FETCH_TIMEOUT_MS = 12000;

type AnnouncementSnapshot = {
  signature: string;
  effectiveTimestamp: string;
};

const announcementUpdateOverrides = new Map<string, string>();

export function recordAnnouncementRealtimeUpdate(announcementId: string, timestamp?: string | null): void {
  if (!announcementId) return;
  const parsed = timestamp ? Date.parse(timestamp) : NaN;
  const iso = Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date().toISOString();
  const prev = announcementUpdateOverrides.get(announcementId);
  if (!prev || Date.parse(iso) > Date.parse(prev)) {
    announcementUpdateOverrides.set(announcementId, iso);
  }
}

export function clearAnnouncementUpdateOverrides(): void {
  announcementUpdateOverrides.clear();
}

async function resolveAnnouncementTimestamps(
  userId: string,
  rows: {
    id: string;
    category: 'penting' | 'agenda' | 'info';
    title: string;
    content: string;
    published_at: string;
    updated_at?: string | null;
    manager_note: string | null;
  }[],
): Promise<Map<string, string>> {
  const storageKey = `${ANNOUNCEMENT_SNAPSHOTS_KEY_PREFIX}${userId}`;
  let previousSnapshots: Record<string, AnnouncementSnapshot> = {};
  try {
    const raw = await AsyncStorage.getItem(storageKey);
    if (raw) {
      previousSnapshots = JSON.parse(raw) as Record<string, AnnouncementSnapshot>;
    }
  } catch {
    previousSnapshots = {};
  }

  const nextSnapshots: Record<string, AnnouncementSnapshot> = {};
  const resolved = new Map<string, string>();
  const hasPreviousSnapshots = Object.keys(previousSnapshots).length > 0;

  for (const item of rows) {
    const signature = `${item.category}|${item.title}|${item.content}|${item.manager_note ?? ''}`;
    const dbTimestamp = item.updated_at || item.published_at;
    const dbMs = Date.parse(dbTimestamp) || 0;
    const overrideIso = announcementUpdateOverrides.get(item.id);
    const overrideMs = overrideIso ? Date.parse(overrideIso) || 0 : 0;
    const prev = previousSnapshots[item.id];
    const prevMs = prev ? Date.parse(prev.effectiveTimestamp) || 0 : 0;

    let effectiveMs = Math.max(dbMs, overrideMs, prevMs);
    if (hasPreviousSnapshots && prev && prev.signature !== signature && dbMs <= prevMs && overrideMs <= prevMs) {
      effectiveMs = Math.max(effectiveMs, Date.now());
    }

    const effectiveTimestamp = effectiveMs > 0 ? new Date(effectiveMs).toISOString() : dbTimestamp;
    resolved.set(item.id, effectiveTimestamp);
    nextSnapshots[item.id] = { signature, effectiveTimestamp };
  }

  try {
    await AsyncStorage.setItem(storageKey, JSON.stringify(nextSnapshots));
  } catch {
    // Ignore storage write errors
  }

  return resolved;
}

type SeenListener = (userId: string, seenAt: number) => void;
const seenListeners = new Set<SeenListener>();

export function subscribeNotificationsSeen(listener: SeenListener): () => void {
  seenListeners.add(listener);
  return () => {
    seenListeners.delete(listener);
  };
}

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
    const current = await getLastSeenNotificationAt(userId);
    const next = Math.max(current, Number.isFinite(timestamp) && timestamp > 0 ? timestamp : 0);
    await AsyncStorage.setItem(`${LAST_SEEN_KEY_PREFIX}${userId}`, String(next));
    for (const listener of seenListeners) {
      listener(userId, next);
    }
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
      .select('id, full_name')
      .eq('property_id', propertyId);
    if (residentsError) throw residentsError;

    const residentList = (residents ?? []) as { id: string; full_name: string }[];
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
        .select('id, period')
        .in('resident_id', residentIds)
        .limit(100),
    ]));
    if (reportsResult.error) throw reportsResult.error;
    if (invoicesResult.error) throw invoicesResult.error;

    const invoices = (invoicesResult.data ?? []) as { id: string; period: string }[];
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

    const ownerNotices = [...reportNotices, ...paymentNotices].sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
    );
    const latestTimestamp = ownerNotices.reduce(
      (max, item) => Math.max(max, Date.parse(item.created_at) || 0),
      0,
    );

    return { userId, isOwner: true, ownerNotices, residentItems: [], latestTimestamp };
  }

  const propertyId = profile?.property_id ?? null;

  const buildAnnouncementQuery = (columns: string, orderBy: string) => {
    const baseQuery = supabase
      .from('announcements')
      .select(columns)
      .order(orderBy, { ascending: false, nullsFirst: false })
      .order('published_at', { ascending: false })
      .limit(20);
    return propertyId
      ? baseQuery.or('property_id.is.null,property_id.eq.' + propertyId)
      : baseQuery.is('property_id', null);
  };

  const announcementsPromise = (async () => {
    const primary = await buildAnnouncementQuery(
      'id, category, title, content, published_at, updated_at, manager_note',
      'updated_at',
    );
    if (!primary.error) return primary;
    const msg = primary.error.message?.toLowerCase() ?? '';
    if (primary.error.code === '42703' || msg.includes('updated_at')) {
      return buildAnnouncementQuery(
        'id, category, title, content, published_at, manager_note',
        'published_at',
      );
    }
    return primary;
  })();

  const buildReportsQuery = (columns: string, orderBy: string) =>
    supabase
      .from('maintenance_reports')
      .select(columns)
      .eq('property_id', propertyId!)
      .order(orderBy, { ascending: false })
      .limit(30);

  const reportsPromise = propertyId
    ? (async () => {
      const primary = await buildReportsQuery(
        'id, resident_id, title, description, status, created_at, updated_at',
        'updated_at',
      );
      if (!primary.error) return primary;
      const msg = primary.error.message?.toLowerCase() ?? '';
      if (primary.error.code === '42703' || msg.includes('updated_at')) {
        return buildReportsQuery(
          'id, resident_id, title, description, status, created_at',
          'created_at',
        );
      }
      return primary;
    })()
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

  const announcementRows = (announcementResult.data ?? []) as unknown as AnnouncementRow[];
  const resolvedAnnouncementTimestamps = await resolveAnnouncementTimestamps(userId, announcementRows);

  const announcementItems: ResidentNotificationItem[] = announcementRows.map((item) => {
    const effectiveTimestamp = resolvedAnnouncementTimestamps.get(item.id) || item.updated_at || item.published_at;
    return {
      id: 'announcement-' + item.id + '-' + effectiveTimestamp,
      kind: 'pengumuman',
      category: item.category,
      title: item.title,
      content: item.content,
      created_at: effectiveTimestamp,
      manager_note: item.manager_note,
    };
  });

  type ReportRow = {
    id: string;
    resident_id?: string | null;
    title: string;
    description: string;
    status: 'baru' | 'diproses' | 'selesai';
    created_at: string;
    updated_at?: string | null;
  };

  const reportItems: ResidentNotificationItem[] = ((reportsResult.data ?? []) as unknown as ReportRow[]).map((report) => ({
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
