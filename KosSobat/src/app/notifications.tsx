import { router } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Info,
  Megaphone,
  Receipt,
  RefreshCw,
  Wrench,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { Text, TouchableOpacity } from '../components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';
import { isAllowedOwnerEmail } from '../services/supabaseAuth';
import {
  findUnpaidResidentsForMonth,
  getCurrentMonthContext,
  type ReminderInvoice,
  type ReminderResident,
} from '../services/paymentReminder';
import { formatLocalizedDate, useLanguage } from '../services/localization';

type OwnerNotice = {
  id: string;
  kind: 'laporan' | 'pembayaran' | 'pengingat';
  title: string;
  content: string;
  created_at: string;
  route: '/owner-reports' | '/owner-payments';
};

type ResidentNotificationItem = {
  id: string;
  kind: 'pengumuman' | 'laporan';
  category: 'penting' | 'agenda' | 'info' | 'laporan';
  title: string;
  content: string;
  created_at: string;
  manager_note?: string | null;
  route?: '/complaint';
};

export default function NotificationsScreen() {
  const { language } = useLanguage();
  const [isOwner, setIsOwner] = useState(false);
  const [ownerNotices, setOwnerNotices] = useState<OwnerNotice[]>([]);
  const [residentItems, setResidentItems] = useState<ResidentNotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('Silakan masuk kembali untuk melihat notifikasi.');

      const { data: profile, error: profileError } = await supabase
        .from('users')
        .select('role, property_id')
        .eq('id', authData.user.id)
        .maybeSingle();
      if (profileError) throw profileError;

      if (profile?.role === 'pemilik') {
        if (!isAllowedOwnerEmail(authData.user.email)) {
          await supabase.auth.signOut();
          throw new Error('Akses ditolak. Hanya 1 akun pemilik utama yang diizinkan.');
        }
        setIsOwner(true);
        setResidentItems([]);

        let propertyId = profile.property_id;
        if (!propertyId) {
          const { data: property, error: propertyError } = await supabase
            .from('properties')
            .select('id')
            .eq('owner_id', authData.user.id)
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
          setOwnerNotices([]);
          return;
        }

        const [reportsResult, invoicesResult] = await Promise.all([
          supabase
            .from('maintenance_reports')
            .select('id, resident_id, title, description, created_at')
            .eq('property_id', propertyId)
            .order('created_at', { ascending: false }),
          supabase
            .from('invoices')
            .select('id, resident_id, period, total, status')
            .in('resident_id', residentIds),
        ]);
        if (reportsResult.error) throw reportsResult.error;
        if (invoicesResult.error) throw invoicesResult.error;

        const invoices = (invoicesResult.data ?? []) as ReminderInvoice[];
        const invoiceIds = invoices.map((invoice) => invoice.id);
        const confirmationsResult = invoiceIds.length
          ? await supabase
              .from('payment_confirmations')
              .select('id, invoice_id, resident_id, submitted_at')
              .in('invoice_id', invoiceIds)
              .order('submitted_at', { ascending: false })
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
        setOwnerNotices([
          ...reminderNotices,
          ...[...reportNotices, ...paymentNotices].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
        ]);
        return;
      }

      setIsOwner(false);
      setOwnerNotices([]);
      const propertyId = profile?.property_id ?? null;

      let announcementQuery = supabase
        .from('announcements')
        .select('id, category, title, content, published_at, manager_note')
        .order('published_at', { ascending: false })
        .limit(20);
      if (propertyId) {
        announcementQuery = announcementQuery.or('property_id.is.null,property_id.eq.' + propertyId);
      } else {
        announcementQuery = announcementQuery.is('property_id', null);
      }

      const reportsPromise = propertyId
        ? supabase
            .from('maintenance_reports')
            .select('id, title, description, status, created_at')
            .eq('property_id', propertyId)
            .neq('resident_id', authData.user.id)
            .order('created_at', { ascending: false })
            .limit(20)
        : Promise.resolve({ data: [], error: null });

      const [announcementResult, reportsResult] = await Promise.all([
        announcementQuery,
        reportsPromise,
      ]);
      if (announcementResult.error) throw announcementResult.error;
      if (reportsResult.error) throw reportsResult.error;

      const statusLabel = (status: 'baru' | 'diproses' | 'selesai') =>
        status === 'baru' ? 'Baru' : status === 'diproses' ? 'Sedang diproses' : 'Selesai';

      const announcementItems: ResidentNotificationItem[] = (announcementResult.data ?? []).map((item) => ({
        id: 'announcement-' + item.id,
        kind: 'pengumuman',
        category: item.category,
        title: item.title,
        content: item.content,
        created_at: item.published_at,
        manager_note: item.manager_note,
      }));

      const reportItems: ResidentNotificationItem[] = (reportsResult.data ?? []).map((report) => ({
        id: 'report-' + report.id,
        kind: 'laporan',
        category: 'laporan',
        title: 'Laporan kerusakan: ' + report.title,
        content: `${report.description}\nStatus: ${statusLabel(report.status)}`,
        created_at: report.created_at,
        route: '/complaint',
      }));

      setResidentItems(
        [...announcementItems, ...reportItems].sort(
          (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
        ),
      );
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Notifikasi gagal dimuat.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(isOwner ? '/owner-home' : '/home'));

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconButton} onPress={back} accessibilityRole="button" accessibilityLabel="Kembali">
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Notifikasi</Text>
          <Text style={styles.headerSubtitle}>
            {isOwner ? 'Laporan kerusakan dan konfirmasi pembayaran' : 'Pengumuman pemilik dan laporan kerusakan'}
          </Text>
        </View>
        <TouchableOpacity style={styles.iconButton} onPress={() => void loadNotifications()} accessibilityRole="button" accessibilityLabel="Muat ulang">
          <RefreshCw size={18} color="#2563EB" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {isLoading ? (
          <View style={styles.emptyState}>
            <ActivityIndicator size="large" color="#2563EB" />
            <Text style={styles.muted}>Memuat notifikasi...</Text>
          </View>
        ) : error ? (
          <View style={styles.emptyState}>
            <Info size={26} color="#DC2626" />
            <Text style={styles.emptyTitle}>Notifikasi tidak dapat dimuat</Text>
            <Text style={styles.muted}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => void loadNotifications()}>
              <Text style={styles.retryText}>Coba lagi</Text>
            </TouchableOpacity>
          </View>
        ) : isOwner ? (
          ownerNotices.length === 0 ? (
            <View style={styles.emptyState}>
              <Bell size={28} color="#94A3B8" />
              <Text style={styles.emptyTitle}>Belum ada notifikasi dari penghuni</Text>
              <Text style={styles.muted}>Laporan kerusakan dan konfirmasi pembayaran penghuni akan muncul di sini.</Text>
            </View>
          ) : (
            ownerNotices.map((notice) => (
              <TouchableOpacity key={notice.id} style={styles.card} onPress={() => router.push(notice.route)} accessibilityRole="button">
                <View style={styles.cardHeading}>
                  <View
                    style={[
                      styles.categoryIcon,
                      notice.kind === 'pembayaran' && styles.paymentIcon,
                      notice.kind === 'pengingat' && styles.reminderIcon,
                    ]}>
                    {notice.kind === 'laporan' ? (
                      <ClipboardList size={18} color="#DC2626" />
                    ) : notice.kind === 'pengingat' ? (
                      <AlertTriangle size={18} color="#B45309" />
                    ) : (
                      <Receipt size={18} color="#15803D" />
                    )}
                  </View>
                  <View style={styles.cardHeadingText}>
                    <Text
                      style={[
                        styles.category,
                        notice.kind === 'pengingat' && { color: '#B45309' },
                        notice.kind === 'pembayaran' && { color: '#15803D' },
                      ]}>
                      {notice.kind === 'laporan'
                        ? 'LAPORAN PENGHUNI'
                        : notice.kind === 'pengingat'
                          ? 'BELUM BAYAR BULAN INI'
                          : 'PEMBAYARAN PENGHUNI'}
                    </Text>
                    <Text style={styles.date}>
                      {formatLocalizedDate(notice.created_at, language, { dateStyle: 'medium', timeStyle: 'short' })}
                    </Text>
                  </View>
                  <ChevronRight size={18} color="#94A3B8" />
                </View>
                <Text style={styles.title}>{notice.title}</Text>
                <Text style={styles.body}>{notice.content}</Text>
              </TouchableOpacity>
            ))
          )
        ) : residentItems.length === 0 ? (
          <View style={styles.emptyState}>
            <Bell size={28} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Belum ada notifikasi</Text>
            <Text style={styles.muted}>Pengumuman pemilik dan laporan kerusakan akan muncul di sini.</Text>
          </View>
        ) : (
          residentItems.map((item) => {
            const cardInner = (
              <>
                <View style={styles.cardHeading}>
                  <View
                    style={[
                      styles.categoryIcon,
                      item.kind === 'pengumuman' && item.category !== 'penting' && styles.infoIcon,
                    ]}>
                    {item.kind === 'laporan' ? (
                      <Wrench size={17} color="#DC2626" />
                    ) : item.category === 'agenda' ? (
                      <CalendarDays size={17} color="#2563EB" />
                    ) : (
                      <Megaphone size={17} color={item.category === 'penting' ? '#B91C1C' : '#2563EB'} />
                    )}
                  </View>
                  <View style={styles.cardHeadingText}>
                    <Text
                      style={[
                        styles.category,
                        (item.kind === 'laporan' || item.category === 'penting') && { color: '#B91C1C' },
                      ]}>
                      {item.kind === 'laporan'
                        ? 'LAPORAN KERUSAKAN'
                        : item.category === 'penting'
                          ? 'PENGUMUMAN PENTING'
                          : item.category === 'agenda'
                            ? 'AGENDA'
                            : 'PENGUMUMAN'}
                    </Text>
                    <Text style={styles.date}>
                      {formatLocalizedDate(item.created_at, language, { dateStyle: 'medium', timeStyle: 'short' })}
                    </Text>
                  </View>
                  {item.route ? <ChevronRight size={18} color="#94A3B8" /> : null}
                </View>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.body}>{item.content}</Text>
                {item.manager_note ? <Text style={styles.note}>Catatan pengelola: {item.manager_note}</Text> : null}
              </>
            );

            return item.route ? (
              <TouchableOpacity key={item.id} style={styles.card} onPress={() => router.push(item.route!)} accessibilityRole="button">
                {cardInner}
              </TouchableOpacity>
            ) : (
              <View key={item.id} style={styles.card}>
                {cardInner}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 72, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  iconButton: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  headerTitleWrap: { flex: 1 },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  headerSubtitle: { marginTop: 3, fontSize: 11, color: '#64748B' },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  card: { padding: 16, gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  categoryIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#FEF2F2', alignItems: 'center', justifyContent: 'center' },
  infoIcon: { backgroundColor: '#EFF6FF' },
  paymentIcon: { backgroundColor: '#DCFCE7' },
  reminderIcon: { backgroundColor: '#FEF3C7' },
  cardHeadingText: { flex: 1, gap: 3 },
  category: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5, color: '#2563EB' },
  date: { fontSize: 11, color: '#64748B' },
  title: { fontSize: 15, lineHeight: 21, fontWeight: '800', color: '#0F172A' },
  body: { fontSize: 13, lineHeight: 20, color: '#475569' },
  note: { padding: 10, borderRadius: 10, backgroundColor: '#F8FAFC', fontSize: 12, lineHeight: 18, color: '#475569' },
  emptyState: { minHeight: 240, padding: 24, gap: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  muted: { fontSize: 12, lineHeight: 18, color: '#64748B', textAlign: 'center' },
  retryButton: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: '#2563EB' },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
});
