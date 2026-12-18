import { router } from 'expo-router';
import {
  AlertTriangle,
  Bell,
  Building2,
  Calendar,
  ChevronRight,
  CreditCard,
  Edit2,
  Home,
  Info,
  Megaphone,
  MapPin,
  MessageSquare,
  Receipt,
  RefreshCw,
  User,
  Wallet,
  Wrench,
} from 'lucide-react-native';
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { BlueBadge } from '../components/BlueBadge';
import { Text, TouchableOpacity } from '../components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useKostDashboard } from '../hooks/useKostDashboard';
import { useNotificationFeed } from '../hooks/useNotificationFeed';
import { useUnreadMessages } from '../hooks/useUnreadMessages';
import { formatLocalizedDate, useLanguage } from '../services/localization';

const APP_LOGO = require('../Prototype/logo.png');

export default function BerandaPenghuniScreen() {
  const { language } = useLanguage();
  const { data, isLoading, isRefreshing, error, refetch, onRefresh, isOffline, offlineSavedAt } = useKostDashboard();
  const { hasUnread, unreadCount } = useNotificationFeed({ markSeenOnFocus: false });
  const { unreadCount: unreadChatCount } = useUnreadMessages();

  const formatRupiah = (value?: number) => {
    if (typeof value !== 'number') return 'Rp 0';
    return `Rp ${value.toLocaleString('id-ID')}`;
  };
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Top Header Bar */}
      <View style={styles.headerBar}>
        <View style={styles.headerLeft}>
          <View style={styles.miniLogoBox}>
            <Image source={APP_LOGO} style={styles.miniLogoImage} resizeMode="cover" accessibilityLabel="Logo KosSobat" />
          </View>
          <View>
            <Text style={styles.headerSub}>{data?.penghuni.namaKos || 'Kos belum terhubung'}</Text>
            <Text style={styles.headerTitle}>Beranda</Text>
          </View>
        </View>

        <TouchableOpacity style={styles.notifBtn} activeOpacity={0.7} onPress={() => router.push('/notifications' as any)}>
          <Bell size={20} color="#0F172A" />
          {hasUnread ? (
            <View style={styles.notifBadge}>
              <Text style={styles.notifBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={['#2563EB']}
            tintColor="#2563EB"
          />
        }>
        {isOffline ? <View style={styles.offlineBanner}><Text style={styles.offlineText}>Tidak dapat menghubungi server — menampilkan data terakhir tersimpan{offlineSavedAt ? ` (${formatLocalizedDate(offlineSavedAt, language, { dateStyle: 'medium', timeStyle: 'short' })})` : ''}</Text></View> : null}
        {isLoading && !data ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#2563EB" />
            <Text style={styles.loadingTitle}>Memuat Data KosSobat...</Text>
            <Text style={styles.loadingSub}>
              Mengambil data kamar, tagihan sewa, dan pengumuman dari server
            </Text>
          </View>
        ) : error ? (
          <View style={styles.errorCard}>
            <AlertTriangle size={24} color="#DC2626" />
            <Text style={styles.errorTitle}>Gagal Mengambil Data</Text>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={refetch} activeOpacity={0.8}>
              <RefreshCw size={14} color="#FFFFFF" />
              <Text style={styles.retryBtnText}>Coba Lagi</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* 1. Hero Card Sapaan */}
            <View style={styles.welcomeCard}>
              <View style={styles.welcomeTopRow}>
                <View style={styles.brandPill}>
                  <Text style={styles.brandPillText}>KOSKU</Text>
                </View>
              </View>

              <Text style={styles.greetingTitle}>
                Selamat datang{data?.penghuni.nama ? `, ${data.penghuni.nama}` : ''}!
              </Text>
            </View>

            {/* 2. Card Tagihan Kos (Keuangan) */}
            {(() => {
              const hasInvoice = Boolean(data?.tagihanTerkini.id && data.tagihanTerkini.id !== '-');
              const isPaid = hasInvoice && data?.tagihanTerkini.status === 'lunas';
              const isPending = hasInvoice && data?.tagihanTerkini.status === 'menunggu_verifikasi';
              return (
                <View style={styles.billCard}>
                  <View style={styles.billHeaderRow}>
                    <View style={styles.billHeaderLeft}>
                      <View style={styles.billIconBox}>
                        <Wallet size={19} color="#FFFFFF" />
                      </View>
                      <View>
                        <Text style={styles.billCategory}>KEUANGAN</Text>
                        <Text style={styles.billTitle}>Tagihan Kos</Text>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.dueDateBadge,
                        isPaid && styles.paidStatusBadge,
                        isPending && styles.pendingStatusBadge,
                      ]}>
                      <Text
                        style={[
                          styles.dueDateText,
                          isPaid && styles.paidStatusText,
                          isPending && styles.pendingStatusText,
                        ]}>
                        {isPaid
                          ? 'Sudah Lunas'
                          : isPending
                            ? 'Menunggu Verifikasi'
                            : hasInvoice
                              ? `Jatuh Tempo ${data?.tagihanTerkini.sisaHari ?? 0} Hari`
                              : 'Belum ada tagihan'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.billBottomRow}>
                    {isPaid ? (
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={styles.paidNoticeTitle}>Pembayaran Lunas</Text>
                        <Text style={styles.paidNoticeSubtitle}>Tidak ada tagihan yang perlu dibayar saat ini.</Text>
                      </View>
                    ) : isPending ? (
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={styles.pendingNoticeTitle}>Sudah Dibayar</Text>
                        <Text style={styles.paidNoticeSubtitle}>Konfirmasi pembayaran sudah dikirim, menunggu verifikasi pemilik.</Text>
                      </View>
                    ) : (
                      <View>
                        <Text style={styles.billAmountLabel}>Total Perlu Dibayar</Text>
                        <Text style={styles.billAmountValue}>
                          {formatRupiah(data?.tagihanTerkini.total ?? 0)}
                        </Text>
                      </View>
                    )}

                    <TouchableOpacity
                      style={styles.detailBtn}
                      activeOpacity={0.8}
                      onPress={() => router.push('/payment')}>
                      <Text style={styles.detailBtnText}>Lihat Detail ➔</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })()}

            {/* 3. Menu (Grid 2x2) */}
            <View style={styles.sectionWrap}>
              <View style={styles.sectionHeaderBetween}>
                <Text style={styles.sectionTitle}>Menu</Text>
              </View>

              <View style={styles.quickGrid}>
                {/* Pembayaran */}
                <TouchableOpacity
                  style={styles.gridCard}
                  activeOpacity={0.7}
                  onPress={() => router.push('/payment')}>
                  <View style={[styles.gridIconBox, { backgroundColor: '#EFF6FF' }]}>
                    <CreditCard size={20} color="#2563EB" />
                  </View>
                  <Text style={styles.gridTitle}>Pembayaran</Text>
                  <Text style={styles.gridDesc}>Tagihan & Riwayat Sewa</Text>
                </TouchableOpacity>

                {/* Lapor Kerusakan */}
                <TouchableOpacity
                  style={styles.gridCard}
                  activeOpacity={0.7}
                  onPress={() => router.push('/complaint')}>
                  <View style={[styles.gridIconBox, { backgroundColor: '#FEE2E2' }]}>
                    <Wrench size={20} color="#DC2626" />
                  </View>
                  <Text style={styles.gridTitle}>Lapor Kerusakan</Text>
                  <Text style={[styles.gridDesc, { color: '#DC2626' }]}>
                    Komplain Cepat 24 Jam
                  </Text>
                </TouchableOpacity>

                {/* Pengumuman */}
                <TouchableOpacity
                  style={styles.gridCard}
                  activeOpacity={0.7}
                  onPress={() => router.push('/announcements')}>
                  <View style={[styles.gridIconBox, { backgroundColor: '#EFF6FF' }]}>
                    <Megaphone size={20} color="#2563EB" />
                  </View>
                  <Text style={styles.gridTitle}>Pengumuman</Text>
                  <Text style={styles.gridDesc}>& Agenda Kegiatan</Text>
                </TouchableOpacity>

                {/* Lokasi dan sensor perangkat */}
                <TouchableOpacity
                  style={styles.gridCard}
                  activeOpacity={0.7}
                  onPress={() => router.push('/location')}>
                  <View style={[styles.gridIconBox, { backgroundColor: '#ECFDF5' }]}>
                    <MapPin size={20} color="#059669" />
                  </View>
                  <Text style={styles.gridTitle}>Lokasi & Sensor</Text>
                  <Text style={styles.gridDesc}>GPS dan gerakan ponsel</Text>
                </TouchableOpacity>
                {/* Kamar & Penghuni */}
                <TouchableOpacity
                  style={styles.gridCard}
                  activeOpacity={0.7}
                  onPress={() => router.push('/explore')}>
                  <View style={[styles.gridIconBox, { backgroundColor: '#EEF2FF' }]}>
                    <Building2 size={20} color="#4F46E5" />
                  </View>
                  <Text style={styles.gridTitle}>Kamar & Penghuni</Text>
                  <Text style={styles.gridDesc}>Data Unit & Profil Warga</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* 4. Section Pengumuman & Agenda */}
            <View style={styles.sectionWrap}>
              <View style={styles.sectionHeaderBetween}>
                <View style={styles.headerIconRow}>
                  <Calendar size={17} color="#2563EB" />
                  <Text style={styles.sectionTitle}>Pengumuman & Agenda</Text>
                </View>
                <TouchableOpacity activeOpacity={0.7} onPress={() => router.push('/announcements')}>
                  <Text style={styles.seeAllLink}>Lihat Semua</Text>
                </TouchableOpacity>
              </View>

              {data?.pengumuman && data.pengumuman.length > 0 ? (
                data.pengumuman.map((item) => (
                  <View key={item.id} style={styles.noticeCard}>
                    <View style={styles.noticeTopRow}>
                      <View
                        style={
                          item.kategori === 'penting' || item.kategori === 'laporan'
                            ? styles.urgentBadge
                            : styles.agendaBadge
                        }>
                        {item.kategori === 'laporan' ? <Wrench size={12} color="#B91C1C" /> : item.kategori === 'penting' ? <View style={styles.redDot} /> : null}
                        <Text
                          style={
                            item.kategori === 'penting' || item.kategori === 'laporan'
                              ? styles.urgentText
                              : styles.agendaText
                          }>
                          {item.kategori === 'penting' ? 'Penting' : item.kategori === 'laporan' ? 'Laporan' : item.kategori === 'agenda' ? 'Agenda' : 'Info'}
                        </Text>
                      </View>
                      <Text style={styles.noticeDate}>{item.tanggal}</Text>
                    </View>
                    <Text style={styles.noticeTitle}>{item.judul}</Text>
                    <Text style={styles.noticeBody}>{item.konten}</Text>
                    {item.catatanPengelola && (
                      <View style={styles.noticeAlertBox}>
                        <Info size={15} color="#64748B" />
                        <Text style={styles.noticeAlertText}>
                          Catatan Pengelola: {item.catatanPengelola}
                        </Text>
                      </View>
                    )}
                  </View>
                ))
              ) : (
                <View style={styles.noticeCard}>
                  <Text style={styles.noticeBody}>Tidak ada pengumuman baru.</Text>
                </View>
              )}
            </View>

            {/* 5. Section Status Pembayaran Terkini */}
            <View style={styles.sectionWrap}>
              <View style={styles.sectionHeaderBetween}>
                <Text style={styles.sectionTitle}>Status Pembayaran Terkini</Text>
                <TouchableOpacity activeOpacity={0.7}>
                  <Text style={styles.seeAllLink}>Riwayat</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.paymentStatusCard}
                activeOpacity={0.8}
                onPress={() => router.push('/payment')}>
                <View style={styles.paymentIconBox}>
                  <Receipt size={20} color="#DC2626" />
                </View>
                <View style={styles.paymentDetailBox}>
                  <Text style={styles.paymentPeriod}>
                    {data?.tagihanTerkini.periode && data.tagihanTerkini.periode !== '-' ? `Bulan ${data.tagihanTerkini.periode}` : 'Belum ada tagihan'}
                  </Text>
                  <Text style={styles.paymentAmount}>
                    {formatRupiah(data?.tagihanTerkini.total ?? 0)}
                  </Text>
                  <Text style={styles.paymentSub}>
                    {data?.tagihanTerkini.keterangan && data.tagihanTerkini.keterangan !== '-' ? data.tagihanTerkini.keterangan : 'Rincian tagihan belum tersedia'}
                  </Text>
                </View>
                <View style={[
                  styles.unpaidPill,
                  data?.tagihanTerkini.status === 'lunas' && styles.paidPill,
                ]}>
                  <Text style={styles.unpaidText}>
                    {data?.tagihanTerkini.id && data.tagihanTerkini.id !== '-'
                      ? data.tagihanTerkini.status === 'lunas' ? 'Lunas' : data.tagihanTerkini.status === 'menunggu_verifikasi' ? 'Menunggu\nVerifikasi' : 'Belum\nBayar'
                      : 'Kosong'}
                  </Text>
                </View>
                <ChevronRight size={18} color="#94A3B8" />
              </TouchableOpacity>
            </View>
          </>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* 6. Bottom Navigation Bar */}
      <View style={styles.bottomNav}>
        {/* Tab Beranda */}
        <TouchableOpacity style={styles.navItem} activeOpacity={0.8}>
          <Home size={21} color="#2563EB" />
          <Text style={[styles.navLabel, styles.navLabelActive]}>Beranda</Text>
        </TouchableOpacity>

        {/* Tab Chat */}
        <TouchableOpacity
          style={styles.navItem}
          activeOpacity={0.8}
          onPress={() => router.push('/forum')}>
          <View style={{ position: 'relative' }}>
            <MessageSquare size={21} color="#64748B" />
            <BlueBadge count={unreadChatCount} />
          </View>
          <Text style={styles.navLabel}>Pesan</Text>
        </TouchableOpacity>

        {/* Tab Profil */}
        <TouchableOpacity
          style={styles.navItem}
          activeOpacity={0.8}
          onPress={() => router.push('/profile')}>
          <User size={21} color="#64748B" />
          <Text style={styles.navLabel}>Profil</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniLogoBox: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniLogoImage: {
    width: 50,
    height: 50,
    borderRadius: 12,
  },
  headerSub: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  notifBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notifBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#2563EB',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 16,
  },

  offlineBanner: { padding: 12, borderRadius: 12, backgroundColor: '#FEF3C7' },
  offlineText: { color: '#92400E', fontSize: 12, lineHeight: 17 },
  // Loading & Error States (Poin 1: REST API & Async)
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    paddingHorizontal: 24,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  loadingTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 8,
  },
  loadingSub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  errorCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
    backgroundColor: '#FEF2F2',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FECACA',
    gap: 8,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#991B1B',
  },
  errorText: {
    fontSize: 13,
    color: '#B91C1C',
    textAlign: 'center',
    marginBottom: 8,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // 1. Welcome Card
  welcomeCard: {
    backgroundColor: '#1E40AF',
    borderRadius: 20,
    padding: 18,
    shadowColor: '#1E40AF',
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 4,
  },
  welcomeTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  brandPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  brandPillText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#1E40AF',
    letterSpacing: 0.5,
  },
  editBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  greetingTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 6,
  },
  // 2. Bill Card
  billCard: {
    backgroundColor: '#EEF4FF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#CFE0FC',
    gap: 14,
  },
  billHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  billHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  billIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  billCategory: {
    fontSize: 10,
    fontWeight: '800',
    color: '#2563EB',
    letterSpacing: 0.5,
  },
  billTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  dueDateBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  dueDateText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  paidStatusBadge: {
    backgroundColor: '#DCFCE7',
  },
  paidStatusText: {
    color: '#15803D',
  },
  pendingStatusBadge: {
    backgroundColor: '#FEF3C7',
  },
  pendingStatusText: {
    color: '#B45309',
  },
  paidNoticeTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#15803D',
  },
  pendingNoticeTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#B45309',
  },
  paidNoticeSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  billBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  billAmountLabel: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 2,
  },
  billAmountValue: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
  },
  detailBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    shadowColor: '#2563EB',
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 3,
  },
  detailBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  // 3. Quick Grid
  sectionWrap: {
    gap: 10,
  },
  sectionHeaderBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  seeAllLink: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  gridCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
    shadowColor: '#000',
    shadowOpacity: 0.02,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 1,
  },
  gridIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  gridTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  gridDesc: {
    fontSize: 11,
    color: '#64748B',
  },

  // 4. Notice
  noticeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  noticeTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  urgentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    gap: 4,
  },
  redDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#DC2626',
  },
  urgentText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  agendaBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  agendaText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2563EB',
  },
  noticeDate: {
    fontSize: 11,
    color: '#64748B',
  },
  noticeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  noticeBody: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
  },
  noticeAlertBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F1F5F9',
    padding: 8,
    borderRadius: 10,
    gap: 6,
    marginTop: 2,
  },
  noticeAlertText: {
    flex: 1,
    fontSize: 11,
    color: '#475569',
    lineHeight: 16,
  },

  // 5. Payment status
  paymentStatusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  paymentIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  paymentDetailBox: {
    flex: 1,
  },
  paymentPeriod: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  paymentAmount: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    marginVertical: 1,
  },
  paymentSub: {
    fontSize: 11,
    color: '#64748B',
  },
  unpaidPill: {
    backgroundColor: '#991B1B',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    alignItems: 'center',
    minWidth: 60,
  },
  paidPill: {
    backgroundColor: '#166534',
  },
  unpaidText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // 6. Bottom Navigation Bar
  bottomNav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingVertical: 10,
    paddingBottom: 20,
    justifyContent: 'space-around',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: -3 },
    shadowRadius: 6,
    elevation: 8,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 60,
  },
  navLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  navLabelActive: {
    color: '#2563EB',
    fontWeight: '800',
  },
  navChatDot: {
    position: 'absolute',
    top: -1,
    right: -2,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2563EB',
  },
});
