import { router } from 'expo-router';
import { ArrowLeft, CheckCircle2, ChevronDown, ChevronRight, HelpCircle, KeyRound } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, TextInput, TouchableOpacity } from './typography';
import { getSupabase } from '../services/supabase';
import { useLocalizedAlert } from '../services/localization';

const FAQ_ITEMS = [
  {
    question: 'Bagaimana cara mengubah kata sandi?',
    answer: 'Buka menu Profil, pilih Ganti Kata Sandi, masukkan kata sandi saat ini, lalu isi dan konfirmasi kata sandi baru.',
  },
  {
    question: 'Bagaimana cara melihat atau membayar tagihan?',
    answer: 'Buka menu Pembayaran untuk melihat tagihan dan statusnya. Batas pembayaran mengikuti tanggal jatuh tempo yang tertera pada tagihan.',
  },
  {
    question: 'Bagaimana cara melaporkan kerusakan?',
    answer: 'Pilih Lapor Kerusakan dari Beranda, isi judul dan detail lokasi kerusakan, lalu kirim laporan kepada pemilik kos.',
  },
  {
    question: 'Bagaimana cara mengubah informasi pribadi?',
    answer: 'Buka Profil, pilih Informasi Pribadi, lalu ubah data yang tersedia. Informasi kos dikelola oleh pemilik atau admin.',
  },
  {
    question: 'Mengapa data belum diperbarui?',
    answer: 'Tarik layar ke bawah atau tekan Muat Ulang. Jika server tidak dapat dihubungi, aplikasi dapat menampilkan data terakhir yang tersimpan.',
  },
];

export function ChangePasswordScreen() {
  const showAlert = useLocalizedAlert();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const savePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      showAlert('Data belum lengkap', 'Isi kata sandi saat ini dan kata sandi baru beserta konfirmasinya.');
      return;
    }
    if (newPassword.length < 8) {
      showAlert('Kata sandi terlalu pendek', 'Gunakan minimal 8 karakter untuk kata sandi baru.');
      return;
    }
    if (newPassword !== confirmPassword) {
      showAlert('Konfirmasi tidak cocok', 'Kata sandi baru dan konfirmasi harus sama.');
      return;
    }

    setIsSaving(true);
    try {
      const supabase = getSupabase();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error('Sesi akun tidak ditemukan. Silakan masuk kembali.');

      const credentials = auth.user.email
        ? { email: auth.user.email, password: currentPassword }
        : auth.user.phone
          ? { phone: auth.user.phone, password: currentPassword }
          : null;
      if (!credentials) throw new Error('Akun ini tidak memiliki alamat surel atau nomor telepon untuk verifikasi.');

      const { error: verifyError } = await supabase.auth.signInWithPassword(credentials);
      if (verifyError) throw new Error('Kata sandi saat ini tidak sesuai.');

      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showAlert('Kata sandi berhasil diubah', 'Gunakan kata sandi baru saat masuk berikutnya.');
    } catch (error) {
      showAlert('Kata sandi gagal diubah', error instanceof Error ? error.message : 'Silakan coba lagi.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')} accessibilityRole="button" accessibilityLabel="Kembali">
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headingWrap}>
          <Text style={styles.heading}>Ganti Kata Sandi</Text>
          <Text style={styles.muted}>Verifikasi kata sandi lama untuk melanjutkan</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.iconCard}><KeyRound size={25} color="#2563EB" /></View>
        <View style={styles.form}>
          <Text style={styles.label}>Kata Sandi Saat Ini</Text>
          <TextInput
            style={styles.input}
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholder="Masukkan kata sandi saat ini"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
          />
          <Text style={styles.label}>Kata Sandi Baru</Text>
          <TextInput
            style={styles.input}
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="Minimal 8 karakter"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <Text style={styles.label}>Konfirmasi Kata Sandi Baru</Text>
          <TextInput
            style={styles.input}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Ulangi kata sandi baru"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <Text style={styles.hint}>Pastikan kata sandi baru terdiri dari minimal 8 karakter.</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={() => void savePassword()} disabled={isSaving} accessibilityRole="button">
            {isSaving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>Simpan Kata Sandi</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function HelpFaqScreen() {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')} accessibilityRole="button" accessibilityLabel="Kembali">
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headingWrap}>
          <Text style={styles.heading}>Bantuan &amp; Tanya Jawab</Text>
          <Text style={styles.muted}>Jawaban untuk hal yang sering ditanyakan</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.iconCard}><HelpCircle size={25} color="#2563EB" /></View>
        <Text style={styles.faqIntro}>Pilih pertanyaan untuk melihat jawabannya.</Text>
        {FAQ_ITEMS.map((item, index) => {
          const expanded = expandedIndex === index;
          return (
            <View style={styles.faqCard} key={item.question}>
              <TouchableOpacity
                style={styles.questionRow}
                onPress={() => setExpandedIndex(expanded ? null : index)}
                accessibilityRole="button"
                accessibilityState={{ expanded }}>
                <Text style={styles.question}>{item.question}</Text>
                {expanded ? <ChevronDown size={19} color="#2563EB" /> : <ChevronRight size={19} color="#64748B" />}
              </TouchableOpacity>
              {expanded ? <Text style={styles.answer}>{item.answer}</Text> : null}
            </View>
          );
        })}
        <View style={styles.contactCard}>
          <CheckCircle2 size={18} color="#15803D" />
          <Text style={styles.contactText}>Jika kendala belum teratasi, hubungi pemilik kos melalui saluran komunikasi yang tersedia.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#F1F5F9' },
  headingWrap: { flex: 1, gap: 3 },
  heading: { color: '#0F172A', fontSize: 16, fontWeight: '800' },
  muted: { color: '#64748B', fontSize: 12, lineHeight: 18 },
  content: { padding: 18, gap: 14, paddingBottom: 36 },
  iconCard: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: '#EAF2FB' },
  form: { padding: 16, gap: 10, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16, backgroundColor: '#FFFFFF' },
  label: { marginTop: 4, color: '#334155', fontSize: 12, fontWeight: '700' },
  input: { minHeight: 46, paddingHorizontal: 12, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, color: '#0F172A', fontSize: 13 },
  hint: { color: '#64748B', fontSize: 11, lineHeight: 17 },
  primaryButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', marginTop: 8, borderRadius: 11, backgroundColor: '#2563EB' },
  primaryButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  faqIntro: { color: '#475569', fontSize: 13, lineHeight: 19 },
  faqCard: { overflow: 'hidden', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14, backgroundColor: '#FFFFFF' },
  questionRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 15, paddingVertical: 12 },
  question: { flex: 1, color: '#0F172A', fontSize: 13, fontWeight: '700', lineHeight: 19 },
  answer: { paddingHorizontal: 15, paddingBottom: 15, color: '#475569', fontSize: 12, lineHeight: 19 },
  contactCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: 12, backgroundColor: '#F0FDF4' },
  contactText: { flex: 1, color: '#166534', fontSize: 12, lineHeight: 18 },
});
