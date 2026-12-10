import { router } from 'expo-router';
import { AlertTriangle, ArrowLeft, Bell, CalendarDays, ChevronRight, ClipboardList, Info, Megaphone, Receipt, RefreshCw } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';
import { isAllowedOwnerEmail } from '../services/supabaseAuth';
import {
  findUnpaidResidentsForMonth,
  getCurrentMonthContext,
  type ReminderInvoice,
  type ReminderResident,
} from '../services/paymentReminder';

type Announcement = {
  id: string;
  category: 'penting' | 'agenda' | 'info';
  title: string;
  content: string;
  published_at: string;
  manager_note: string | null;
  property_id: string | null;
};
type ResidentNotice = {
  id: string;
  kind: 'laporan' | 'pembayaran' | 'pengingat';
  title: string;
  content: string;
  created_at: string;
  route: '/owner-reports' | '/owner-payments';
};

export default function AnnouncementsScreen() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [residentNotices, setResidentNotices] = useState<ResidentNotice[]>([]);
  const [canPublish, setCanPublish] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnnouncements = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('Silakan masuk kembali untuk melihat notifikasi.');

      const { data: profile, error: profileError } = await supabase.from('users')
        .select('role, property_id').eq('id', authData.user.id).maybeSingle();
      if (profileError) throw profileError;

      if (profile?.role === 'pemilik') {
        if (!isAllowedOwnerEmail(authData.user.email)) {
          await supabase.auth.signOut();
          throw new Error('Akses ditolak. Hanya 1 akun pemilik utama yang diizinkan.');
        }
        setCanPublish(true);
        let propertyId = profile.property_id;
        if (!propertyId) {
          const { data: property, error: propertyError } = await supabase.from('properties')
            .select('id')
            .eq('owner_id', authData.user.id)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
          if (propertyError) throw propertyError;
          propertyId = property?.id ?? null;
        }
        if (!propertyId) throw new Error('Properti kos belum terhubung dengan akun pemilik.');

        const { data: residents, error: residentsError } = await supabase.from('resident_details')
          .select('id, full_name, room, floor').eq('property_id', propertyId);
        if (residentsError) throw residentsError;
        const residentList = (residents ?? []) as ReminderResident[];
        const names = Object.fromEntries(residentList.map((resident) => [resident.id, resident.full_name]));
        const residentIds = Object.keys(names);
        if (!residentIds.length) {
          setResidentNotices([]);
          setItems([]);
          return;
        }

        const [reportsResult, invoicesResult] = await Promise.all([
          supabase.from('maintenance_reports').select('id, resident_id, title, description, created_at')
            .eq('property_id', propertyId).order('created_at', { ascending: false }),
          supabase.from('invoices').select('id, resident_id, period, total, due_date, status').in('resident_id', residentIds),
        ]);
        if (reportsResult.error) throw reportsResult.error;
        if (invoicesResult.error) throw invoicesResult.error;

        const invoices = (invoicesResult.data ?? []) as ReminderInvoice[];
        const invoiceIds = invoices.map((invoice) => invoice.id);
        const confirmationsResult = invoiceIds.length
          ? await supabase.from('payment_confirmations').select('id, invoice_id, resident_id, submitted_at')
              .in('invoice_id', invoiceIds).order('submitted_at', { ascending: false })
          : { data: [], error: null };
        if (confirmationsResult.error) throw confirmationsResult.error;

        const { monthLabel } = getCurrentMonthContext();
        const pendingIds = new Set((confirmationsResult.data ?? []).map((item) => item.invoice_id));
        const unpaidReminders = findUnpaidResidentsForMonth(residentList, invoices, pendingIds);
        const reminderTimestamp = new Date().toISOString();
        const reminderNotices: ResidentNotice[] = unpaidReminders.map((item) => ({
          id: 'unpaid-reminder-' + item.resident.id,
          kind: 'pengingat',
          title: `Pengingat ${monthLabel}: ${item.resident.full_name} belum bayar`,
          content: item.status === 'belum_ditagih'
            ? `Penghuni${item.resident.room ? ' kamar ' + item.resident.room : ''} belum dibuatkan tagihan bulan ${monthLabel}. Segera terbitkan tagihan.`
            : `Tagihan bulan ${item.period || monthLabel} belum dibayar. Ketuk untuk mengingatkan penghuni.`,
          created_at: reminderTimestamp,
          route: '/owner-payments',
        }));

        const periods = Object.fromEntries(invoices.map((invoice) => [invoice.id, invoice.period]));
        const reportNotices: ResidentNotice[] = (reportsResult.data ?? []).map((report) => ({
          id: 'report-' + report.id,
          kind: 'laporan',
          title: 'Laporan kerusakan: ' + report.title,
          content: (names[report.resident_id] ?? 'Penghuni') + ' mengirim laporan. ' + report.description,
          created_at: report.created_at,
          route: '/owner-reports',
        }));
        const paymentNotices: ResidentNotice[] = (confirmationsResult.data ?? []).map((confirmation) => ({
          id: 'payment-' + confirmation.id,
          kind: 'pembayaran',
          title: 'Konfirmasi pembayaran',
          content: (names[confirmation.resident_id] ?? 'Penghuni') + ' mengirim bukti/konfirmasi untuk tagihan ' + (periods[confirmation.invoice_id] ?? '') + '.',
          created_at: confirmation.submitted_at,
          route: '/owner-payments',
        }));
        setResidentNotices([
          ...reminderNotices,
          ...[...reportNotices, ...paymentNotices].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
        ]);
        setItems([]);
        return;
      }

      setCanPublish(false);
      setResidentNotices([]);
      let announcementQuery = supabase.from('announcements')
        .select('id, category, title, content, published_at, manager_note, property_id')
        .order('published_at', { ascending: false });
      const propertyId = profile?.property_id ?? null;
      if (propertyId) announcementQuery = announcementQuery.or('property_id.is.null,property_id.eq.' + propertyId);
      else announcementQuery = announcementQuery.is('property_id', null);
      const { data, error: queryError } = await announcementQuery;
      if (queryError) throw queryError;
      setItems((data ?? []) as Announcement[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Notifikasi gagal dimuat.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { void loadAnnouncements(); }, [loadAnnouncements]);

  const back = () => router.canGoBack() ? router.back() : router.replace(canPublish ? '/owner-home' : '/home');

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconButton} onPress={back} accessibilityRole="button" accessibilityLabel="Kembali">
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>{canPublish ? 'Notifikasi dari penghuni' : 'Notifikasi & Pengumuman'}</Text>
          <Text style={styles.headerSubtitle}>{canPublish ? 'Laporan kerusakan dan konfirmasi pembayaran' : 'Pengumuman dari pengelola kos'}</Text>
        </View>
        <TouchableOpacity style={styles.iconButton} onPress={() => void loadAnnouncements()} accessibilityRole="button" accessibilityLabel="Muat ulang">
          <RefreshCw size={18} color="#2563EB" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {isLoading ? (
          <View style={styles.emptyState}><ActivityIndicator size="large" color="#2563EB" /><Text style={styles.muted}>Memuat notifikasi...</Text></View>
        ) : error ? (
          <View style={styles.emptyState}>
            <Info size={26} color="#DC2626" />
            <Text style={styles.emptyTitle}>Notifikasi tidak dapat dimuat</Text>
            <Text style={styles.muted}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => void loadAnnouncements()}><Text style={styles.retryText}>Coba lagi</Text></TouchableOpacity>
          </View>
        ) : canPublish ? residentNotices.length === 0 ? (
          <View style={styles.emptyState}>
            <Bell size={28} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Belum ada notifikasi dari penghuni</Text>
            <Text style={styles.muted}>Laporan kerusakan dan konfirmasi pembayaran penghuni akan muncul di sini.</Text>
          </View>
        ) : residentNotices.map((notice) => (
          <TouchableOpacity key={notice.id} style={styles.card} onPress={() => router.push(notice.route)} accessibilityRole="button">
            <View style={styles.cardHeading}>
              <View style={[styles.categoryIcon, notice.kind === 'pembayaran' && styles.paymentIcon, notice.kind === 'pengingat' && styles.reminderIcon]}>
                {notice.kind === 'laporan'
                  ? <ClipboardList size={18} color="#DC2626" />
                  : notice.kind === 'pengingat'
                    ? <AlertTriangle size={18} color="#B45309" />
                    : <Receipt size={18} color="#15803D" />}
              </View>
              <View style={styles.cardHeadingText}>
                <Text style={styles.category}>{notice.kind === 'laporan' ? 'LAPORAN PENGHUNI' : notice.kind === 'pengingat' ? 'PENGINGAT PEMBAYARAN' : 'PEMBAYARAN PENGHUNI'}</Text>
                <Text style={styles.date}>{new Date(notice.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</Text>
              </View>
              <ChevronRight size={18} color="#94A3B8" />
            </View>
            <Text style={styles.title}>{notice.title}</Text>
            <Text style={styles.body}>{notice.content}</Text>
          </TouchableOpacity>
        )) : items.length === 0 ? (
          <View style={styles.emptyState}>
            <Bell size={28} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Belum ada pengumuman</Text>
            <Text style={styles.muted}>Pengumuman dari pengelola kos akan muncul di sini.</Text>
          </View>
        ) : items.map((item) => (
          <View key={item.id} style={styles.card}>
            <View style={styles.cardHeading}>
              <View style={[styles.categoryIcon, item.category === 'penting' && styles.importantIcon]}>
                {item.category === 'agenda' ? <CalendarDays size={17} color="#2563EB" /> : <Megaphone size={17} color={item.category === 'penting' ? '#B91C1C' : '#2563EB'} />}
              </View>
              <View style={styles.cardHeadingText}>
                <Text style={styles.category}>{item.category === 'penting' ? 'PENTING' : item.category === 'agenda' ? 'AGENDA' : 'INFO'}</Text>
                <Text style={styles.date}>{new Date(item.published_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</Text>
              </View>
            </View>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.body}>{item.content}</Text>
            {item.manager_note ? <Text style={styles.note}>Catatan pengelola: {item.manager_note}</Text> : null}
          </View>
        ))}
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
  importantIcon: { backgroundColor: '#FEF2F2' },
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