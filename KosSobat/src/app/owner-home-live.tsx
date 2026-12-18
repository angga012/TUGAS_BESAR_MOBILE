import { router, useFocusEffect } from 'expo-router';
import { AlertTriangle, Bell, Building2, CheckCircle2, ChevronRight, ClipboardList, Home, Megaphone, MessageSquare, Receipt, RefreshCw, User, Users } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, RefreshControl, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { BlueBadge } from '../components/BlueBadge';
import { Text, TouchableOpacity } from '../components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNotificationFeed } from '../hooks/useNotificationFeed';
import { useUnreadMessages } from '../hooks/useUnreadMessages';
<<<<<<< HEAD
import { isMissingVerificationColumnError, verifySingleOwnerSession } from '../services/supabaseAuth';
=======
import { getSupabase } from '../services/supabase';
import { verifySingleOwnerSession } from '../services/supabaseAuth';
>>>>>>> 31f720133f3bbfcc16689c6c411ff603660293d4
import {
  findUnpaidResidentsForMonth,
  getCurrentMonthContext,
  notifyOwnerUnpaidResidentsOncePerDay,
  type ReminderInvoice,
  type ReminderResident,
  type UnpaidResidentReminder,
} from '../services/paymentReminder';

type Property = { id: string; name: string; address: string; type: string; room_count: number; floor_count: number };

const APP_LOGO = require('../Prototype/logo.png');

const QUICK_ACTIONS = [
  { title: 'Penghuni', description: 'Kelola data penghuni', icon: Users, color: '#2563EB', background: '#EFF6FF', route: '/owner-rooms' },
  { title: 'Laporan', description: 'Lihat laporan masuk', icon: ClipboardList, color: '#DC2626', background: '#FEF2F2', route: '/owner-reports' },
  { title: 'Tagihan', description: 'Atur tagihan kos', icon: Receipt, color: '#15803D', background: '#ECFDF5', route: '/owner-payments' },
  { title: 'Pengumuman', description: 'Info untuk penghuni', icon: Megaphone, color: '#7C3AED', background: '#F5F3FF', route: '/announcements' },
] as const;

export default function OwnerHomeScreen() {
  const [ownerName, setOwnerName] = useState('');
  const [property, setProperty] = useState<Property | null>(null);
  const [occupiedRoomCount, setOccupiedRoomCount] = useState(0);
  const [vacantRoomCount, setVacantRoomCount] = useState(0);
  const [totalIncome, setTotalIncome] = useState(0);
  const [paidInvoiceCount, setPaidInvoiceCount] = useState(0);
  const [unpaidReminders, setUnpaidReminders] = useState<UnpaidResidentReminder[]>([]);
  const [pendingVerificationCount, setPendingVerificationCount] = useState(0);
  const { hasUnread, unreadCount } = useNotificationFeed({ markSeenOnFocus: false });
  const { unreadCount: unreadChatCount } = useUnreadMessages();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);
  const isFetchingRef = useRef(false);
  const pendingSilentRef = useRef(false);

  const load = useCallback(async (refresh = false, silent = false) => {
    if (isFetchingRef.current) {
      if (silent) pendingSilentRef.current = true;
      return;
    }
    isFetchingRef.current = true;
    try {
<<<<<<< HEAD
      const { supabase, user, ownerName: verifiedOwnerName } = await verifySingleOwnerSession();
      setOwnerName(verifiedOwnerName);
      const { data, error: propertyError } = await supabase.from('properties')
        .select('id, name, address, type, room_count, floor_count')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (propertyError) throw propertyError;
      setProperty(data);
      if (!data) {
        setOccupiedRoomCount(0);
        setVacantRoomCount(0);
        setTotalIncome(0);
        setPaidInvoiceCount(0);
        setUnpaidReminders([]);
        setPendingVerificationCount(0);
      } else {
        let { data: residents, error: residentsError } = await supabase.from('resident_details')
          .select('id, full_name, room, floor, verification_status').eq('property_id', data.id).order('room');
        if (residentsError && isMissingVerificationColumnError(residentsError)) {
          const fallback = await supabase.from('resident_details')
            .select('id, full_name, room, floor').eq('property_id', data.id).order('room');
          residents = fallback.data as typeof residents;
          residentsError = fallback.error;
        }
        if (residentsError) throw residentsError;
        const rawResidents = (residents ?? []) as (ReminderResident & { verification_status?: string | null })[];
        const residentList = rawResidents.filter(
          (resident) => !resident.verification_status || resident.verification_status === 'approved',
        );
        const pendingCount = rawResidents.filter(
          (resident) => resident.verification_status === 'pending',
        ).length;
        setPendingVerificationCount(pendingCount);
        const occupiedSet = new Set(
          residentList
            .filter((resident) => resident.room && resident.floor)
            .map((resident) => `${resident.floor}:${resident.room}`),
        );
        const occupiedCount = Math.min(occupiedSet.size, data.room_count);
        setOccupiedRoomCount(occupiedCount);
        setVacantRoomCount(Math.max(0, data.room_count - occupiedCount));
        const residentIds = residentList.map((resident) => resident.id);
        if (!residentIds.length) {
          setTotalIncome(0);
          setPaidInvoiceCount(0);
          setUnpaidReminders([]);
        } else {
          const { data: allInvoices, error: invoicesError } = await supabase.from('invoices')
            .select('id, resident_id, period, total, due_date, status').in('resident_id', residentIds);
          if (invoicesError) throw invoicesError;
          const invoiceList = (allInvoices ?? []) as ReminderInvoice[];
          const paid = invoiceList.filter((invoice) => invoice.status === 'paid');
          setTotalIncome(paid.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0));
          setPaidInvoiceCount(paid.length);
=======
      let currentRefresh = refresh;
      let currentSilent = silent;
      do {
        pendingSilentRef.current = false;
        if (currentRefresh) setRefreshing(true);
        else if (!currentSilent && !hasLoadedRef.current) setLoading(true);
        if (!currentSilent) setError(null);
        try {
          const { supabase, user, ownerName: verifiedOwnerName } = await verifySingleOwnerSession();
          setOwnerName(verifiedOwnerName);
          const { data, error: propertyError } = await supabase.from('properties')
            .select('id, name, address, type, room_count, floor_count')
            .eq('owner_id', user.id)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
          if (propertyError) throw propertyError;
          setProperty(data);
          if (!data) {
            setOccupiedRoomCount(0);
            setVacantRoomCount(0);
            setTotalIncome(0);
            setPaidInvoiceCount(0);
            setUnpaidReminders([]);
          } else {
            const { data: residents, error: residentsError } = await supabase.from('resident_details')
              .select('id, full_name, room, floor').eq('property_id', data.id).order('room');
            if (residentsError) throw residentsError;
            const residentList = (residents ?? []) as ReminderResident[];
            const occupiedCount = Math.min(residentList.length, data.room_count);
            setOccupiedRoomCount(occupiedCount);
            setVacantRoomCount(Math.max(0, data.room_count - occupiedCount));
            const residentIds = residentList.map((resident) => resident.id);
            if (!residentIds.length) {
              setTotalIncome(0);
              setPaidInvoiceCount(0);
              setUnpaidReminders([]);
            } else {
              const { data: allInvoices, error: invoicesError } = await supabase.from('invoices')
                .select('id, resident_id, period, total, due_date, status').in('resident_id', residentIds);
              if (invoicesError) throw invoicesError;
              const invoiceList = (allInvoices ?? []) as ReminderInvoice[];
              const paid = invoiceList.filter((invoice) => invoice.status === 'paid');
              setTotalIncome(paid.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0));
              setPaidInvoiceCount(paid.length);
>>>>>>> 31f720133f3bbfcc16689c6c411ff603660293d4

              const invoiceIds = invoiceList.map((invoice) => invoice.id);
              const { data: confirmations, error: confError } = invoiceIds.length
                ? await supabase.from('payment_confirmations').select('invoice_id').in('invoice_id', invoiceIds)
                : { data: [], error: null };
              if (confError) throw confError;
              const pendingIds = new Set((confirmations ?? []).map((item) => item.invoice_id));
              const reminders = findUnpaidResidentsForMonth(residentList, invoiceList, pendingIds);
              setUnpaidReminders(reminders);
              void notifyOwnerUnpaidResidentsOncePerDay(reminders);
            }
          }
          hasLoadedRef.current = true;
        } catch (loadError) {
          if (!currentSilent || !hasLoadedRef.current) {
            setError(loadError instanceof Error ? loadError.message : 'Data properti gagal dimuat.');
          }
        } finally {
          setLoading(false);
          setRefreshing(false);
        }
        currentRefresh = false;
        currentSilent = true;
      } while (pendingSilentRef.current);
    } finally {
      pendingSilentRef.current = false;
      isFetchingRef.current = false;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load(false, hasLoadedRef.current);
    }, [load]),
  );

  useEffect(() => {
    const supabase = getSupabase();
    const channelId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const channel = typeof supabase.channel === 'function'
      ? supabase
        .channel(`owner-home-income-${channelId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, () => {
          void load(false, true);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_confirmations' }, () => {
          void load(false, true);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'resident_details' }, () => {
          void load(false, true);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'properties' }, () => {
          void load(false, true);
        })
        .subscribe()
      : null;

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void load(false, true);
      }
    });

    const pollTimer = setInterval(() => {
      if (AppState.currentState === 'active') {
        void load(false, true);
      }
    }, 10000);

    return () => {
      if (channel) void supabase.removeChannel(channel);
      appStateSub.remove();
      clearInterval(pollTimer);
    };
  }, [load]);

  const firstName = ownerName.trim().split(/\s+/)[0] || 'Pemilik';
  const monthLabel = getCurrentMonthContext().monthLabel;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
        <View style={styles.brand}>
          <Image source={APP_LOGO} style={styles.brandLogo} resizeMode="cover" accessibilityLabel="Logo KosSobat" />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.headerEyebrow}>KOSSOBAT · PENGELOLA</Text>
          <Text style={styles.heading}>Beranda</Text>
        </View>
        <TouchableOpacity style={styles.headerButton} onPress={() => router.push('/notifications' as any)} accessibilityRole="button" accessibilityLabel="Notifikasi">
          <Bell size={20} color="#0F172A" />
          {hasUnread ? (
            <View style={styles.notifBadge}>
              <Text style={styles.notifBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} colors={['#2563EB']} tintColor="#2563EB" />}
      >
        {loading ? (
          <View style={styles.stateCard}><ActivityIndicator size="large" color="#2563EB" /><Text style={styles.muted}>Memuat ringkasan kos...</Text></View>
        ) : error ? (
          <View style={styles.stateCard}>
            <RefreshCw size={26} color="#DC2626" />
            <Text style={styles.cardTitle}>Data belum dapat dimuat</Text>
            <Text style={styles.muted}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => void load()}><Text style={styles.retryText}>Coba lagi</Text></TouchableOpacity>
          </View>
        ) : property ? (
          <>
            <View style={styles.welcome}>
              <View style={styles.welcomeTop}>
                <View>
                  <Text style={styles.welcomeEyebrow}>SELAMAT DATANG</Text>
                  <Text style={styles.welcomeTitle}>{firstName}!</Text>
                </View>
                <View style={styles.welcomeIcon}><Home size={21} color="#FFFFFF" /></View>
              </View>
              <Text style={styles.welcomeText}>Pantau aktivitas dan kebutuhan kosmu dari satu tempat.</Text>
            </View>

            <View style={styles.incomeCard}>
              <View style={styles.incomeTopRow}>
                <View style={styles.incomeHeaderLeft}>
                  <View style={styles.incomeIcon}><Receipt size={18} color="#FFFFFF" /></View>
                  <View style={styles.incomeLabelWrap}>
                    <Text style={styles.incomeEyebrow}>PEMASUKAN</Text>
                    <Text style={styles.incomeLabel}>Pembayaran penghuni</Text>
                  </View>
                </View>
                <View style={styles.paidBadge}>
                  <CheckCircle2 size={12} color="#15803D" />
                  <Text style={styles.paidBadgeText}>{paidInvoiceCount} lunas</Text>
                </View>
              </View>
              <View style={styles.incomeBottomRow}>
                <View style={styles.incomeAmountWrap}>
                  <Text style={styles.incomeCaption}>Total pemasukan</Text>
                  <Text style={styles.incomeAmount}>Rp {totalIncome.toLocaleString('id-ID')}</Text>
                </View>
                <TouchableOpacity style={styles.incomeDetailButton} activeOpacity={0.8} onPress={() => router.push('/owner-payments')}>
                  <Text style={styles.incomeDetailText}>Lihat Detail</Text>
                  <ChevronRight size={15} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>

            {pendingVerificationCount > 0 ? (
              <TouchableOpacity
                style={styles.verificationBanner}
                activeOpacity={0.85}
                onPress={() => router.push('/owner-rooms')}
                accessibilityRole="button"
                accessibilityLabel="Verifikasi pendaftar penghuni baru">
                <View style={styles.verificationIcon}><Users size={18} color="#1D4ED8" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.verificationTitle}>Verifikasi Penghuni Baru ({pendingVerificationCount})</Text>
                  <Text style={styles.verificationSub}>Ketuk untuk menyetujui atau menolak pendaftaran masuk kos.</Text>
                </View>
                <ChevronRight size={17} color="#1D4ED8" />
              </TouchableOpacity>
            ) : null}

            {unpaidReminders.length > 0 ? (
              <View style={styles.reminderCard}>
                <View style={styles.reminderTop}>
                  <View style={styles.reminderIcon}><AlertTriangle size={18} color="#B45309" /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reminderTitle}>Pengingat tagihan · {monthLabel}</Text>
                    <Text style={styles.reminderSub}>{unpaidReminders.length} penghuni belum melakukan pembayaran bulan ini.</Text>
                  </View>
                </View>
                {unpaidReminders.slice(0, 4).map((item) => (
                  <Text key={item.resident.id} style={styles.reminderItem}>
                    • {item.resident.full_name}{item.resident.room ? ` (Kamar ${item.resident.room})` : ''} — {item.status === 'belum_ditagih' ? 'belum dibuatkan tagihan' : 'belum bayar'}
                  </Text>
                ))}
                {unpaidReminders.length > 4 ? (
                  <Text style={styles.reminderSub}>+{unpaidReminders.length - 4} penghuni lainnya</Text>
                ) : null}
                <TouchableOpacity style={styles.reminderButton} activeOpacity={0.8} onPress={() => router.push('/owner-payments')}>
                  <Text style={styles.reminderButtonText}>Beri Info / Kelola Tagihan</Text>
                  <ChevronRight size={15} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View><Text style={styles.sectionTitle}>Menu utama</Text><Text style={styles.sectionCaption}>Kelola kegiatan kos</Text></View>
              </View>
              <View style={styles.quickGrid}>
                {QUICK_ACTIONS.map(({ title, description, icon: Icon, color, background, route }) => (
                  <TouchableOpacity key={title} style={styles.quickCard} activeOpacity={0.75} onPress={() => router.push(route)}>
                    <View style={[styles.quickIcon, { backgroundColor: background }]}><Icon size={20} color={color} /></View>
                    <Text style={styles.quickTitle}>{title}</Text>
                    <Text style={styles.quickDescription}>{description}</Text>
                    <ChevronRight size={16} color="#94A3B8" style={styles.quickChevron} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </>
        ) : (
          <View style={styles.stateCard}>
            <Building2 size={30} color="#94A3B8" />
            <Text style={styles.cardTitle}>Properti belum tersedia</Text>
            <Text style={styles.muted}>Data properti belum ditemukan di akun ini.</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => void load()}><Text style={styles.retryText}>Coba lagi</Text></TouchableOpacity>
          </View>
        )}
        <View style={{ height: 14 }} />
      </ScrollView>

      <View style={styles.bottomNav}>
        <TouchableOpacity style={styles.navItem} accessibilityRole="button" accessibilityLabel="Beranda aktif">
          <Home size={21} color="#2563EB" /><Text style={[styles.navLabel, styles.navLabelActive]}>Beranda</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => router.replace('/owner-forum')} accessibilityRole="button" accessibilityLabel="Pesan">
          <View style={{ position: 'relative' }}>
            <MessageSquare size={21} color="#64748B" />
            <BlueBadge count={unreadChatCount} />
          </View>
          <Text style={styles.navLabel}>Pesan</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => router.replace('/owner-profile')} accessibilityRole="button" accessibilityLabel="Profil">
          <User size={21} color="#64748B" /><Text style={styles.navLabel}>Profil</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  brand: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  brandLogo: { width: 40, height: 40, borderRadius: 12 },
  headerText: { flex: 1, gap: 2 },
  headerEyebrow: { fontSize: 9, fontWeight: '800', letterSpacing: 1, color: '#64748B' },
  heading: { fontSize: 18, fontWeight: '900', color: '#0F172A' },
  headerButton: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9', position: 'relative' },
  notifBadge: { position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: '#2563EB', borderWidth: 1.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  notifBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  content: { flexGrow: 1, padding: 16, paddingBottom: 20, gap: 14 },
  welcome: { padding: 18, borderRadius: 20, backgroundColor: '#1E40AF' },
  welcomeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  welcomeEyebrow: { color: '#BFDBFE', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  welcomeTitle: { marginTop: 3, color: '#FFFFFF', fontSize: 24, fontWeight: '900' },
  welcomeIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.16)' },
  welcomeText: { maxWidth: 260, marginTop: 10, color: '#DBEAFE', fontSize: 12, lineHeight: 18 },
  incomeCard: { padding: 16, borderRadius: 20, backgroundColor: '#EEF4FF', borderWidth: 1, borderColor: '#CFE0FC', gap: 14 },
  incomeTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  incomeHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  incomeIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#2563EB' },
  incomeLabelWrap: { flex: 1, gap: 3 },
  incomeEyebrow: { color: '#2563EB', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  incomeLabel: { color: '#0F172A', fontSize: 14, fontWeight: '800' },
  paidBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12, backgroundColor: '#DCFCE7' },
  paidBadgeText: { color: '#15803D', fontSize: 10, fontWeight: '800' },
  incomeBottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8 },
  incomeAmountWrap: { flex: 1 },
  incomeCaption: { marginBottom: 2, color: '#64748B', fontSize: 11 },
  incomeAmount: { color: '#0F172A', fontSize: 22, fontWeight: '900' },
  incomeDetailButton: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, backgroundColor: '#2563EB' },
  incomeDetailText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  reminderCard: { padding: 15, borderRadius: 18, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', gap: 7 },
  reminderTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2 },
  reminderIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center' },
  reminderTitle: { color: '#92400E', fontSize: 14, fontWeight: '800' },
  reminderSub: { color: '#B45309', fontSize: 11, lineHeight: 16 },
  reminderItem: { color: '#78350F', fontSize: 12, lineHeight: 17, fontWeight: '600' },
  reminderButton: { marginTop: 4, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 11, backgroundColor: '#D97706' },
  reminderButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  verificationBanner: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 14, borderRadius: 16, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE' },
  verificationIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#DBEAFE', alignItems: 'center', justifyContent: 'center' },
  verificationTitle: { color: '#1E3A8A', fontSize: 13, fontWeight: '800' },
  verificationSub: { marginTop: 2, color: '#1D4ED8', fontSize: 11, lineHeight: 16 },
  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { color: '#0F172A', fontSize: 16, fontWeight: '900' },
  sectionCaption: { marginTop: 2, color: '#64748B', fontSize: 11 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  quickCard: { width: '48.5%', minHeight: 130, padding: 13, borderRadius: 15, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  quickIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  quickTitle: { marginTop: 10, color: '#0F172A', fontSize: 13, fontWeight: '800' },
  quickDescription: { marginTop: 3, paddingRight: 12, color: '#64748B', fontSize: 10, lineHeight: 15 },
  quickChevron: { position: 'absolute', right: 11, top: 12 },
  stateCard: { minHeight: 220, justifyContent: 'center', alignItems: 'center', gap: 11, padding: 22, borderRadius: 17, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  cardTitle: { color: '#0F172A', fontSize: 15, fontWeight: '800', textAlign: 'center' },
  muted: { color: '#64748B', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  retryButton: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: 10, backgroundColor: '#2563EB' },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  bottomNav: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 10, paddingBottom: 14, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  navItem: { minWidth: 68, alignItems: 'center', justifyContent: 'center', gap: 4 },
  navLabel: { color: '#64748B', fontSize: 10, fontWeight: '600' },
  navLabelActive: { color: '#2563EB', fontWeight: '800' },
});