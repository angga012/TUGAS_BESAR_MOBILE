import { router } from 'expo-router';
import { ArrowLeft, DoorOpen, GraduationCap, Home, MapPin, MessageSquare, RefreshCw, User, Users } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';

type Resident = {
  id: string;
  full_name: string;
  room: string | null;
  origin_address: string | null;
  institution: string | null;
};

export default function ExploreRoomsScreen() {
  const [residents, setResidents] = useState<Resident[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadResidents = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);

    try {
      const supabase = getSupabase();
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('Silakan masuk untuk melihat daftar penghuni.');

      const { data, error: residentsError } = await supabase
        .from('users')
        .select('id, full_name, room, origin_address, institution')
        .eq('role', 'penghuni')
        .neq('id', authData.user.id)
        .order('full_name', { ascending: true });

      if (residentsError) throw residentsError;
      setResidents((data ?? []) as Resident[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Data penghuni gagal dimuat.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadResidents();
  }, [loadResidents]);

  const back = () => router.canGoBack() ? router.back() : router.replace('/home');

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.iconButton}
          onPress={back}
          accessibilityRole="button"
          accessibilityLabel="Kembali">
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerCopy}>
          <Text style={styles.heading}>Kamar & Penghuni</Text>
          <Text style={styles.subtitle}>Kenali penghuni lain di KosSobat</Text>
        </View>
        <TouchableOpacity
          style={styles.iconButton}
          onPress={() => void loadResidents(true)}
          accessibilityRole="button"
          accessibilityLabel="Muat ulang daftar penghuni">
          <RefreshCw size={18} color="#2563EB" />
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.muted}>Memuat data penghuni...</Text>
        </View>
      ) : error && residents.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
          <TouchableOpacity
            style={styles.retry}
            onPress={() => void loadResidents()}
            accessibilityRole="button">
            <Text style={styles.retryText}>Coba lagi</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => void loadResidents(true)}
              colors={['#2563EB']}
              tintColor="#2563EB"
            />
          }>
          {error ? <Text style={styles.refreshError}>{error}</Text> : null}
          <View style={styles.summary}>
            <View style={styles.summaryIcon}>
              <Users size={20} color="#2563EB" />
            </View>
            <View style={styles.summaryCopy}>
              <Text style={styles.summaryTitle}>Penghuni lain</Text>
              <Text style={styles.summarySubtitle}>Akun penghuni yang terdaftar di aplikasi</Text>
            </View>
            <View style={styles.countBadge}>
              <Text style={styles.countText}>{residents.length}</Text>
            </View>
          </View>

          {residents.length === 0 ? (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Users size={25} color="#64748B" />
              </View>
              <Text style={styles.emptyTitle}>Belum ada penghuni lain</Text>
              <Text style={styles.muted}>Data penghuni lain akan muncul di sini setelah mereka mendaftar.</Text>
            </View>
          ) : (
            <>
              <Text style={styles.sectionTitle}>Daftar penghuni</Text>
              {residents.map((resident) => (
                <View key={resident.id} style={styles.residentCard}>
                  <View style={styles.avatar}>
                    <Text style={styles.initial}>{resident.full_name.trim().charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={styles.residentInfo}>
                    <Text style={styles.residentName}>{resident.full_name}</Text>
                    <View style={styles.detailRow}>
                      <DoorOpen size={14} color="#64748B" />
                      <Text style={styles.detailText}>Kamar {resident.room || 'belum diisi'}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <MapPin size={14} color="#64748B" />
                      <Text style={styles.detailText}>Alamat: {resident.origin_address || 'belum diisi'}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <GraduationCap size={14} color="#64748B" />
                      <Text style={styles.detailText}>Kampus / tempat kerja: {resident.institution || 'belum diisi'}</Text>
                    </View>
                  </View>
                </View>
              ))}
            </>
          )}
        </ScrollView>
      )}

      <View style={styles.nav}>
        <TouchableOpacity style={styles.navItem} onPress={() => router.push('/home')}>
          <Home size={20} color="#64748B" />
          <Text style={styles.navText}>Beranda</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => router.push('/forum')}>
          <MessageSquare size={20} color="#64748B" />
          <Text style={styles.navText}>Forum</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => router.push('/profile')}>
          <User size={20} color="#64748B" />
          <Text style={styles.navText}>Profil</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 68, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#F1F5F9' },
  headerCopy: { flex: 1 },
  heading: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  subtitle: { marginTop: 2, fontSize: 11, color: '#64748B' },
  content: { flexGrow: 1, padding: 16, gap: 12, paddingBottom: 28 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 },
  summaryIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#EFF6FF' },
  summaryCopy: { flex: 1, gap: 3 },
  summaryTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  summarySubtitle: { fontSize: 11, color: '#64748B' },
  countBadge: { minWidth: 34, height: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderRadius: 17, backgroundColor: '#DBEAFE' },
  countText: { color: '#1D4ED8', fontSize: 13, fontWeight: '800' },
  sectionTitle: { marginTop: 4, color: '#0F172A', fontSize: 14, fontWeight: '800' },
  residentCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 15 },
  avatar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#DBEAFE' },
  initial: { color: '#1D4ED8', fontSize: 17, fontWeight: '800' },
  residentInfo: { flex: 1, gap: 5 },
  residentName: { color: '#0F172A', fontSize: 14, fontWeight: '800' },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  detailText: { flex: 1, color: '#64748B', fontSize: 12, lineHeight: 17 },
  empty: { minHeight: 200, padding: 22, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  emptyIcon: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#F1F5F9' },
  emptyTitle: { color: '#0F172A', fontSize: 15, fontWeight: '800', textAlign: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  muted: { color: '#64748B', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  error: { color: '#B91C1C', fontSize: 13, lineHeight: 20, textAlign: 'center' },
  refreshError: { padding: 11, borderRadius: 10, backgroundColor: '#FEF2F2', color: '#B91C1C', fontSize: 12 },
  retry: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: 10, backgroundColor: '#2563EB' },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  nav: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 10, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderColor: '#E2E8F0' },
  navItem: { alignItems: 'center', gap: 3, padding: 4 },
  navText: { fontSize: 10, color: '#64748B' },
});
