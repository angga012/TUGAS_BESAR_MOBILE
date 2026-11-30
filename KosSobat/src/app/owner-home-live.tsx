import { router } from 'expo-router';
import { Bell, Building2, ClipboardList, DoorOpen, Home, Megaphone, MessageSquare, Receipt, RefreshCw, User, Users } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';

type Property = { id: string; name: string; address: string; type: string; room_count: number; floor_count: number };

export default function OwnerHomeScreen() {
  const [ownerName, setOwnerName] = useState('');
  const [property, setProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error('Sesi pemilik tidak ditemukan. Silakan masuk kembali.');
      setOwnerName(auth.user.user_metadata?.name ?? auth.user.email ?? 'Pemilik');
      const { data, error: propertyError } = await supabase.from('properties').select('id, name, address, type, room_count, floor_count').eq('owner_id', auth.user.id).maybeSingle();
      if (propertyError) throw propertyError;
      setProperty(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Data properti gagal dimuat.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <View style={styles.header}>
      <View style={styles.brand}><Building2 color="#FFFFFF" size={20} /></View>
      <View style={{ flex: 1 }}><Text style={styles.heading}>Beranda Pemilik</Text><Text style={styles.muted}>{ownerName}</Text></View>
      <TouchableOpacity style={styles.icon} onPress={() => router.push('/announcements')} accessibilityRole="button" accessibilityLabel="Notifikasi">
        <Bell size={20} color="#0F172A" />
      </TouchableOpacity>
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      {loading ? <ActivityIndicator size="large" color="#2563EB" /> : error ? <View style={styles.empty}><Text style={styles.title}>Data belum dapat dimuat</Text><Text style={styles.muted}>{error}</Text><TouchableOpacity style={styles.button} onPress={load}><RefreshCw size={15} color="#FFFFFF"/><Text style={styles.buttonText}>Coba lagi</Text></TouchableOpacity></View> : property ? <>
        <View style={styles.card}>
          <View style={styles.row}><Building2 size={20} color="#2563EB"/><Text style={styles.title}>{property.name}</Text></View>
          <Text style={styles.muted}>{property.address}</Text>
          <Text style={styles.tag}>{property.type}</Text>
        </View>
        <View style={styles.card}>
          <View style={styles.row}><DoorOpen size={19} color="#2563EB"/><Text style={styles.title}>Unit terdaftar</Text></View>
          <Text style={styles.count}>{property.room_count}</Text>
          <Text style={styles.muted}>{property.floor_count} lantai</Text>
        </View>
      </> : <View style={styles.empty}><Building2 size={28} color="#94A3B8"/><Text style={styles.title}>Properti belum tersedia</Text><Text style={styles.muted}>Data properti belum ditemukan di akun ini.</Text></View>}
      <View style={styles.links}>
        <TouchableOpacity style={styles.link} onPress={() => router.push('/owner-rooms')}><Users size={18} color="#2563EB"/><Text style={styles.linkText}>Penghuni</Text></TouchableOpacity>
        <TouchableOpacity style={styles.link} onPress={() => router.push('/owner-reports')}><ClipboardList size={18} color="#DC2626"/><Text style={styles.linkText}>Laporan</Text></TouchableOpacity>
        <TouchableOpacity style={styles.link} onPress={() => router.push('/owner-payments')}><Receipt size={18} color="#15803D"/><Text style={styles.linkText}>Tagihan</Text></TouchableOpacity>
        <TouchableOpacity style={styles.link} onPress={() => router.push('/announcements')}><Megaphone size={18} color="#2563EB"/><Text style={styles.linkText}>Pengumuman</Text></TouchableOpacity>
      </View>
    </ScrollView>
    <View style={styles.bottomNav}>
      <TouchableOpacity style={styles.navItem} accessibilityRole="button" accessibilityLabel="Home aktif">
        <Home size={21} color="#2563EB" /><Text style={[styles.navLabel, styles.navLabelActive]}>Home</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.navItem} onPress={() => router.replace('/owner-forum')} accessibilityRole="button" accessibilityLabel="Chat">
        <MessageSquare size={21} color="#64748B" /><Text style={styles.navLabel}>Chat</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.navItem} onPress={() => router.replace('/owner-profile')} accessibilityRole="button" accessibilityLabel="Profil">
        <User size={21} color="#64748B" /><Text style={styles.navLabel}>Profil</Text>
      </TouchableOpacity>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  brand: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#1E40AF', alignItems: 'center', justifyContent: 'center' },
  heading: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  muted: { fontSize: 12, lineHeight: 18, color: '#64748B' },
  icon: { padding: 10 },
  content: { padding: 16, paddingBottom: 24, gap: 12 },
  card: { backgroundColor: '#FFFFFF', padding: 18, borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  title: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: '#EFF6FF', color: '#1D4ED8', fontSize: 11, fontWeight: '700' },
  count: { fontSize: 32, fontWeight: '900', color: '#1E40AF' },
  empty: { minHeight: 180, justifyContent: 'center', alignItems: 'center', gap: 10, padding: 20, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  button: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, backgroundColor: '#2563EB' },
  buttonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  link: { width: '48%', minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 14, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0' },
  linkText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  bottomNav: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 10, paddingBottom: 16, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  navItem: { minWidth: 64, alignItems: 'center', justifyContent: 'center', gap: 3 },
  navLabel: { color: '#64748B', fontSize: 11, fontWeight: '600' },
  navLabelActive: { color: '#2563EB', fontWeight: '800' },
});
