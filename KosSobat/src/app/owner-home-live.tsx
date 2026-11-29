import { router } from 'expo-router';
import { Building2, DoorOpen, LogOut, Megaphone, MessageSquare, RefreshCw, User } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';

type Property = { id: string; name: string; address: string; type: string };

export default function OwnerHomeScreen() {
  const [ownerName, setOwnerName] = useState('');
  const [property, setProperty] = useState<Property | null>(null);
  const [roomCount, setRoomCount] = useState(0);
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
      const { data, error: propertyError } = await supabase.from('properties').select('id, name, address, type').eq('owner_id', auth.user.id).maybeSingle();
      if (propertyError) throw propertyError;
      setProperty(data);
      if (data) {
        const { count, error: roomsError } = await supabase.from('property_rooms').select('id', { count: 'exact', head: true }).eq('property_id', data.id);
        if (roomsError) throw roomsError;
        setRoomCount(count ?? 0);
      } else setRoomCount(0);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Data properti gagal dimuat.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const logout = async () => {
    try {
      const { error: signOutError } = await getSupabase().auth.signOut();
      if (signOutError) throw signOutError;
      router.replace('/');
    } catch (signOutError) {
      Alert.alert('Gagal keluar', signOutError instanceof Error ? signOutError.message : 'Silakan coba lagi.');
    }
  };

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <View style={styles.header}>
      <View style={styles.brand}><Building2 color="#FFFFFF" size={20} /></View>
      <View style={{ flex: 1 }}><Text style={styles.heading}>Beranda Pemilik</Text><Text style={styles.muted}>{ownerName}</Text></View>
      <TouchableOpacity style={styles.icon} onPress={logout} accessibilityLabel="Keluar"><LogOut size={18} color="#DC2626" /></TouchableOpacity>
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
          <Text style={styles.count}>{roomCount}</Text>
          <Text style={styles.muted}>Jumlah unit berasal dari data kamar properti.</Text>
        </View>
      </> : <View style={styles.empty}><Building2 size={28} color="#94A3B8"/><Text style={styles.title}>Properti belum tersedia</Text><Text style={styles.muted}>Data properti belum ditemukan di akun ini.</Text></View>}
      <View style={styles.links}>
        <TouchableOpacity style={styles.link} onPress={() => router.push('/owner-rooms')}><DoorOpen size={18} color="#2563EB"/><Text style={styles.linkText}>Data Kamar</Text></TouchableOpacity>
        <TouchableOpacity style={styles.link} onPress={() => router.push('/owner-forum')}><MessageSquare size={18} color="#2563EB"/><Text style={styles.linkText}>Pesan</Text></TouchableOpacity>
        <TouchableOpacity style={styles.link} onPress={() => router.push('/announcements')}><Megaphone size={18} color="#2563EB"/><Text style={styles.linkText}>Pengumuman</Text></TouchableOpacity>
        <TouchableOpacity style={styles.link} onPress={() => router.push('/owner-profile')}><User size={18} color="#2563EB"/><Text style={styles.linkText}>Profil</Text></TouchableOpacity>
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  brand: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#1E40AF', alignItems: 'center', justifyContent: 'center' },
  heading: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  muted: { fontSize: 12, lineHeight: 18, color: '#64748B' },
  icon: { padding: 10 },
  content: { padding: 16, gap: 12 },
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
});
