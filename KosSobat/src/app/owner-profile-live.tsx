import { router } from 'expo-router';
import { ArrowLeft, Building2, Home, LogOut, Mail, MapPin, MessageSquare, Phone, User } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';
import { unregisterPushNotificationsAsync } from '../services/notification';

export default function OwnerProfileScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [property, setProperty] = useState<{ name: string; address: string; type: string; room_count: number; floor_count: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const supabase = getSupabase();
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!auth.user) throw new Error('Sesi akun tidak ditemukan. Silakan masuk kembali.');
        const { data: profile, error: profileError } = await supabase.from('profiles').select('name, phone').eq('id', auth.user.id).maybeSingle();
        if (profileError) throw profileError;
        const { data: propertyData, error: propertyError } = await supabase.from('properties').select('name, address, type, room_count, floor_count').eq('owner_id', auth.user.id).maybeSingle();
        if (propertyError) throw propertyError;
        if (!active) return;
        setName(profile?.name ?? auth.user.user_metadata?.name ?? auth.user.email ?? 'Pemilik');
        setPhone(profile?.phone ?? auth.user.user_metadata?.phone ?? '');
        setEmail(auth.user.email ?? '');
        setProperty(propertyData);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Profil gagal dimuat.');
      } finally { if (active) setLoading(false); }
    };
    load();
    return () => { active = false; };
  }, []);

  const logout = async () => {
    try {
      await unregisterPushNotificationsAsync();
      const { error: signOutError } = await getSupabase().auth.signOut();
      if (signOutError) throw signOutError;
      router.replace('/');
    } catch (signOutError) { Alert.alert('Gagal keluar', signOutError instanceof Error ? signOutError.message : 'Silakan coba lagi.'); }
  };

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <View style={styles.header}>
      <TouchableOpacity style={styles.icon} onPress={() => router.canGoBack() ? router.back() : router.replace('/owner-home')}><ArrowLeft size={19} color="#0F172A" /></TouchableOpacity>
      <Text style={styles.headerTitle}>Profil Pemilik</Text>
      <View style={{ width: 40 }} />
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      {loading ? <ActivityIndicator size="large" color="#2563EB" /> : error ? <Text style={styles.error}>{error}</Text> : <>
        <View style={styles.card}>
          <View style={styles.avatar}><User size={24} color="#FFFFFF" /></View>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.role}>Pemilik kos</Text>
          <View style={styles.divider} />
          <View style={styles.row}><Mail size={16} color="#2563EB"/><Text style={styles.value}>{email || 'Email tidak tersedia'}</Text></View>
          <View style={styles.row}><Phone size={16} color="#2563EB"/><Text style={styles.value}>{phone || 'Nomor telepon belum diisi'}</Text></View>
        </View>
        <View style={styles.card}>
          <View style={styles.row}><Building2 size={18} color="#2563EB"/><Text style={styles.sectionTitle}>Properti terdaftar</Text></View>
          {property ? <>
            <Text style={styles.propertyName}>{property.name}</Text>
            <View style={styles.row}><MapPin size={15} color="#64748B"/><Text style={styles.value}>{property.address || 'Alamat belum diisi'}</Text></View>
            <Text style={styles.type}>{property.type}</Text>
            <Text style={styles.value}>{property.room_count} kamar · {property.floor_count} lantai</Text>
          </> : <Text style={styles.value}>Belum ada properti yang terhubung.</Text>}
        </View>
        <TouchableOpacity style={styles.logoutButton} onPress={logout}><LogOut size={17} color="#B91C1C"/><Text style={styles.logoutText}>Keluar dari akun</Text></TouchableOpacity>
      </>}
    </ScrollView>
    <View style={styles.bottomNav}>
      <TouchableOpacity style={styles.navItem} onPress={() => router.replace('/owner-home')} accessibilityRole="button" accessibilityLabel="Home">
        <Home size={21} color="#64748B" /><Text style={styles.navLabel}>Home</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.navItem} onPress={() => router.replace('/owner-forum')} accessibilityRole="button" accessibilityLabel="Chat">
        <MessageSquare size={21} color="#64748B" /><Text style={styles.navLabel}>Chat</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.navItem} accessibilityRole="button" accessibilityLabel="Profil aktif">
        <User size={21} color="#2563EB" /><Text style={[styles.navLabel, styles.navLabelActive]}>Profil</Text>
      </TouchableOpacity>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  icon: { padding: 10 },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  content: { padding: 16, paddingBottom: 24, gap: 12 },
  card: { padding: 18, gap: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 },
  avatar: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1E40AF', alignSelf: 'center' },
  name: { textAlign: 'center', fontSize: 18, fontWeight: '800', color: '#0F172A' },
  role: { textAlign: 'center', fontSize: 12, color: '#64748B' },
  divider: { height: 1, backgroundColor: '#E2E8F0' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  value: { flex: 1, fontSize: 13, lineHeight: 19, color: '#475569' },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  propertyName: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  type: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 9, backgroundColor: '#EFF6FF', color: '#1D4ED8', fontSize: 11, fontWeight: '700' },
  logoutButton: { minHeight: 50, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, backgroundColor: '#FEF2F2' },
  logoutText: { fontSize: 13, fontWeight: '800', color: '#B91C1C' },
  error: { padding: 16, fontSize: 13, color: '#B91C1C', backgroundColor: '#FEF2F2', borderRadius: 12 },
  bottomNav: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 10, paddingBottom: 16, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  navItem: { minWidth: 64, alignItems: 'center', justifyContent: 'center', gap: 3 },
  navLabel: { color: '#64748B', fontSize: 11, fontWeight: '600' },
  navLabelActive: { color: '#2563EB', fontWeight: '800' },
});
