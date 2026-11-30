import { router } from 'expo-router';
import { ArrowLeft, ClipboardList, MessageSquare, Wrench } from 'lucide-react-native';
import { ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ComplaintScreen() {
  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <View style={styles.header}>
      <TouchableOpacity style={styles.icon} onPress={() => router.canGoBack() ? router.back() : router.replace('/home')}><ArrowLeft size={20} color="#0F172A" /></TouchableOpacity>
      <Text style={styles.heading}>Laporan Kerusakan</Text>
      <View style={{ width: 40 }} />
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.badge}><Wrench size={22} color="#2563EB" /></View>
        <Text style={styles.title}>Belum ada laporan</Text>
        <Text style={styles.body}>Daftar laporan contoh sudah dibersihkan. Fitur penyimpanan laporan belum tersedia di database aplikasi.</Text>
        <TouchableOpacity style={styles.chatButton} onPress={() => router.push('/forum')}>
          <MessageSquare size={17} color="#FFFFFF" />
          <Text style={styles.chatText}>Sampaikan ke pengelola lewat chat</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.note}><ClipboardList size={17} color="#64748B"/><Text style={styles.noteText}>Riwayat laporan akan muncul setelah fitur laporan tersambung ke database.</Text></View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  heading: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  content: { flexGrow: 1, justifyContent: 'center', gap: 12, padding: 18 },
  card: { alignItems: 'center', gap: 12, padding: 22, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  badge: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#EFF6FF' },
  title: { fontSize: 16, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  body: { fontSize: 13, lineHeight: 20, color: '#64748B', textAlign: 'center' },
  chatButton: { minHeight: 44, width: '100%', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 11, backgroundColor: '#2563EB' },
  chatText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 13, borderRadius: 12, backgroundColor: '#F1F5F9' },
  noteText: { flex: 1, fontSize: 12, lineHeight: 18, color: '#64748B' },
});
