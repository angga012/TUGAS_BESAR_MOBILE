import { router } from 'expo-router';
import { ArrowLeft, Building2, DoorOpen, Home, Mail, MapPin, MessageSquare, Phone, RefreshCw, User } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';

type Room = { id: string; number: string; floor: string };
type Resident = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  origin_address: string | null;
  room: string | null;
  floor: string | null;
  activity_status: string | null;
  institution: string | null;
};

export default function OwnerRoomsScreen() {
  const [propertyName, setPropertyName] = useState('');
  const [registeredRoomCount, setRegisteredRoomCount] = useState(0);
  const [floorCount, setFloorCount] = useState(0);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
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
      const { data: property, error: propertyError } = await supabase.from('properties').select('id, name, room_count, floor_count').eq('owner_id', auth.user.id).maybeSingle();
      if (propertyError) throw propertyError;
      if (!property) { setPropertyName(''); setRegisteredRoomCount(0); setFloorCount(0); setRooms([]); setResidents([]); return; }
      setPropertyName(property.name);
      setRegisteredRoomCount(property.room_count);
      setFloorCount(property.floor_count);
      const [roomsResult, residentsResult] = await Promise.all([
        supabase.from('property_rooms').select('id, number, floor').eq('property_id', property.id).order('number'),
        supabase.from('resident_details').select('id, full_name, email, phone, origin_address, room, floor, activity_status, institution').eq('property_id', property.id).order('room'),
      ]);
      const { data, error: roomError } = roomsResult;
      if (roomError) throw roomError;
      setRooms(data ?? []);
      if (residentsResult.error) throw residentsResult.error;
      setResidents((residentsResult.data ?? []) as Resident[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Data kamar gagal dimuat.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <View style={styles.header}>
      <TouchableOpacity style={styles.iconButton} onPress={() => router.canGoBack() ? router.back() : router.replace('/owner-home')}><ArrowLeft size={20} color="#0F172A" /></TouchableOpacity>
      <View style={{ flex: 1 }}><Text style={styles.heading}>Data Kamar</Text><Text style={styles.sub}>{propertyName || 'Properti akun pemilik'}</Text></View>
      <TouchableOpacity style={styles.iconButton} onPress={load}><RefreshCw size={17} color="#2563EB" /></TouchableOpacity>
    </View>
    {loading ? <View style={styles.center}><ActivityIndicator size="large" color="#2563EB" /></View> : error ? <View style={styles.center}><Text style={styles.error}>{error}</Text><TouchableOpacity style={styles.retry} onPress={load}><Text style={styles.retryText}>Coba lagi</Text></TouchableOpacity></View> : <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.summary}><Building2 size={19} color="#2563EB"/><Text style={styles.summaryText}>{registeredRoomCount} kamar · {floorCount} lantai</Text></View>
      <Text style={styles.sectionTitle}>Penghuni terdaftar ({residents.length})</Text>
      {residents.map((resident) => <View key={resident.id} style={styles.residentCard}>
        <View style={styles.roomIcon}><User size={18} color="#2563EB" /></View>
        <View style={styles.residentInfo}>
          <Text style={styles.roomName}>{resident.full_name}</Text>
          <Text style={styles.sub}>Kamar {resident.room ?? '—'} · Lantai {resident.floor ?? '—'}</Text>
          <Text style={styles.residentDetail}>{resident.activity_status === 'mahasiswa' ? 'Mahasiswa' : resident.activity_status === 'karyawan' ? 'Karyawan' : 'Status belum diisi'}{resident.institution ? ` · ${resident.institution}` : ''}</Text>
          <View style={styles.residentContact}><Mail size={13} color="#64748B"/><Text style={styles.residentDetail}>{resident.email || 'Email belum diisi'}</Text></View>
          <View style={styles.residentContact}><Phone size={13} color="#64748B"/><Text style={styles.residentDetail}>{resident.phone || 'Nomor telepon belum diisi'}</Text></View>
          <View style={styles.residentContact}><MapPin size={13} color="#64748B"/><Text style={styles.residentDetail}>{resident.origin_address || 'Alamat asal belum diisi'}</Text></View>
        </View>
      </View>)}
      {rooms.length === 0 && residents.length === 0 ? <View style={styles.empty}><DoorOpen size={28} color="#94A3B8"/><Text style={styles.emptyTitle}>Belum ada penghuni terdaftar</Text><Text style={styles.sub}>Penghuni akan muncul di sini setelah mendaftar dengan nama kos yang sama.</Text></View> : rooms.map((room) => <View key={room.id} style={styles.roomCard}>
        <View style={styles.roomIcon}><DoorOpen size={18} color="#2563EB" /></View>
        <View style={{ flex: 1 }}><Text style={styles.roomName}>Kamar {room.number}</Text><Text style={styles.sub}>{room.floor ? `Lantai ${room.floor}` : 'Lantai belum ditentukan'}</Text></View>
      </View>)}
    </ScrollView>}
    <View style={styles.nav}>
      <TouchableOpacity style={styles.navItem} onPress={() => router.push('/owner-home')}><Home size={19} color="#64748B"/><Text style={styles.navText}>Beranda</Text></TouchableOpacity>
      <TouchableOpacity style={styles.navItem} onPress={() => router.push('/owner-forum')}><MessageSquare size={19} color="#64748B"/><Text style={styles.navText}>Pesan</Text></TouchableOpacity>
      <TouchableOpacity style={styles.navItem} onPress={() => router.push('/owner-profile')}><User size={19} color="#64748B"/><Text style={styles.navText}>Profil</Text></TouchableOpacity>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 66, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  heading: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  sub: { fontSize: 12, lineHeight: 18, color: '#64748B' },
  content: { padding: 16, gap: 10, paddingBottom: 28 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 15, borderRadius: 14, backgroundColor: '#EFF6FF' },
  summaryText: { fontSize: 13, fontWeight: '800', color: '#1E40AF' },
  sectionTitle: { marginTop: 6, fontSize: 14, fontWeight: '800', color: '#0F172A' },
  roomCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14 },
  residentCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14 },
  residentInfo: { flex: 1, gap: 5 },
  residentDetail: { flexShrink: 1, color: '#64748B', fontSize: 12, lineHeight: 17 },
  residentContact: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  roomIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#EFF6FF' },
  roomName: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  empty: { minHeight: 200, padding: 20, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  error: { fontSize: 13, color: '#B91C1C', textAlign: 'center' },
  retry: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: 10, backgroundColor: '#2563EB' },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  nav: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 10, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderColor: '#E2E8F0' },
  navItem: { alignItems: 'center', gap: 3, padding: 4 },
  navText: { fontSize: 10, color: '#64748B' },
});
