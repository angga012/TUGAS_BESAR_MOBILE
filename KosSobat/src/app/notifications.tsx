import { router } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellRing,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Info,
  Megaphone,
  Receipt,
  RefreshCw,
  Wrench,
} from 'lucide-react-native';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, TouchableOpacity } from '../components/typography';
import { useNotificationFeed } from '../hooks/useNotificationFeed';
import { formatLocalizedDate, useLanguage } from '../services/localization';

export default function NotificationsScreen() {
  const { language } = useLanguage();
  const {
    isOwner,
    ownerNotices,
    residentItems,
    isLoading,
    error,
    refresh,
  } = useNotificationFeed({ markSeenOnFocus: true });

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
            {isOwner ? 'Laporan kerusakan dan konfirmasi pembayaran' : 'Pengumuman, tagihan, pengingat, dan laporan'}
          </Text>
        </View>
        <TouchableOpacity style={styles.iconButton} onPress={() => void refresh()} accessibilityRole="button" accessibilityLabel="Muat ulang">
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
            <TouchableOpacity style={styles.retryButton} onPress={() => void refresh()}>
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
            <Text style={styles.muted}>Pengumuman pemilik, pengingat tagihan, dan laporan kerusakan akan muncul di sini.</Text>
          </View>
        ) : (
          residentItems.map((item) => {
            const isReminder = item.kind === 'pengingat';
            const isInvoice = item.kind === 'tagihan';
            const isReportOrUrgent = item.kind === 'laporan' || item.category === 'penting';
            const cardInner = (
              <>
                <View style={styles.cardHeading}>
                  <View
                    style={[
                      styles.categoryIcon,
                      item.kind === 'pengumuman' && item.category !== 'penting' && styles.infoIcon,
                      isInvoice && styles.infoIcon,
                      isReminder && styles.reminderIcon,
                    ]}>
                    {item.kind === 'laporan' ? (
                      <Wrench size={17} color="#DC2626" />
                    ) : isReminder ? (
                      <BellRing size={17} color="#B45309" />
                    ) : isInvoice ? (
                      <Receipt size={17} color="#2563EB" />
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
                        isReportOrUrgent && { color: '#B91C1C' },
                        isReminder && { color: '#B45309' },
                      ]}>
                      {item.kind === 'laporan'
                        ? 'LAPORAN KERUSAKAN'
                        : isReminder
                          ? 'PENGINGAT PEMBAYARAN'
                          : isInvoice
                            ? 'TAGIHAN KOS'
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
              <TouchableOpacity
                key={item.id}
                style={styles.card}
                onPress={() => {
                  if (item.kind === 'laporan' && item.reportId) {
                    router.push({ pathname: '/complaint', params: { reportId: item.reportId } });
                    return;
                  }
                  router.push(item.route!);
                }}
                accessibilityRole="button">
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
