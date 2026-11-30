import { router } from 'expo-router';
import { ArrowLeft, Compass, Home, MessageSquare, User } from 'lucide-react-native';
import { ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ExploreRoomsScreen() {
  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <View style={styles.header}>
      <TouchableOpacity style={styles.icon} onPress={() => router.canGoBack() ? router.back() : router.replace('/home')}><ArrowLeft size={20} color="#0F172A" /></TouchableOpacity>
      <Text style={styles.heading}>Jelajahi Kos</Text>
      <View style={{ width: 40 }} />
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.empty}>
        <View style={styles.compass}><Compass size={26} color="#2563EB" /></View>
        <Text style={styles.title}>Belum ada listing kamar</Text>
        <Text style={styles.body}>Fitur listing kamar belum tersambung ke database. Data kamar dan penghuni contoh tidak ditampilkan.</Text>
      </View>
    </ScrollView>
    <View style={styles.nav}>
      <TouchableOpacity style={styles.navItem} onPress={() => router.push('/home')}><Home size={20} color="#64748B"/><Text style={styles.navText}>Beranda</Text></TouchableOpacity>
      <TouchableOpacity style={styles.navItem} onPress={() => router.push('/forum')}><MessageSquare size={20} color="#64748B"/><Text style={styles.navText}>Forum</Text></TouchableOpacity>
      <TouchableOpacity style={styles.navItem} onPress={() => router.push('/profile')}><User size={20} color="#64748B"/><Text style={styles.navText}>Profil</Text></TouchableOpacity>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 58, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  heading: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  content: { flexGrow: 1, padding: 18, justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 12, padding: 24, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 18 },
  compass: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#EFF6FF' },
  title: { fontSize: 16, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  body: { fontSize: 13, lineHeight: 20, color: '#64748B', textAlign: 'center' },
  nav: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 10, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderColor: '#E2E8F0' },
  navItem: { alignItems: 'center', gap: 3, padding: 4 },
  navText: { fontSize: 10, color: '#64748B' },
});
