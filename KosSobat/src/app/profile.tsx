import { router, useFocusEffect } from 'expo-router';
import {
  Camera,
  ChevronRight,
  Check,
  Globe2,
  HelpCircle,
  Home,
  KeyRound,
  LogOut,
  MessageSquare,
  User,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Image,
  Modal,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { BlueBadge } from '../components/BlueBadge';
import { Text, TouchableOpacity } from '../components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useUnreadMessages } from '../hooks/useUnreadMessages';
import { getSupabase } from '../services/supabase';
import { unregisterPushNotificationsAsync } from '../services/notification';
import { loadCurrentResidentProfile, type ResidentProfile } from '../services/residentProfile';
import { translateText, useLanguage, useLocalizedAlert } from '../services/localization';
import type { AppLanguage } from '../services/localization';

export default function ProfileScreen() {
  const { language, changeLanguage } = useLanguage();
  const showAlert = useLocalizedAlert();
  const { unreadCount: unreadChatCount } = useUnreadMessages();
  const [profile, setProfile] = useState<ResidentProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [infoModal, setInfoModal] = useState<{ title: string; content: string } | null>(null);
  const [isLanguageModalVisible, setIsLanguageModalVisible] = useState(false);

  const selectLanguage = async (nextLanguage: AppLanguage) => {
    try {
      await changeLanguage(nextLanguage);
      setIsLanguageModalVisible(false);
    } catch (error) {
      showAlert(
        'Bahasa gagal diubah',
        error instanceof Error ? error.message : 'Pilihan bahasa tidak dapat disimpan.',
      );
    }
  };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const loadProfile = async () => {
        try {
          const result = await loadCurrentResidentProfile();
          if (active) {
            setProfile(result.profile);
            setProfileError(result.warning);
          }
        } catch (error) {
          if (active) setProfileError(error instanceof Error ? error.message : 'Data profil gagal dimuat.');
        }
      };
      void loadProfile();
      return () => { active = false; };
    }, []),
  );

  const displayName = profile?.name || 'Nama belum tersedia';
  const initials = displayName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'P';

  const handleLogout = async () => {
    try {
      await unregisterPushNotificationsAsync();
      const { error } = await getSupabase().auth.signOut();
      if (error) throw error;
      router.replace('/');
    } catch (error) {
      showAlert('Gagal keluar', error instanceof Error ? error.message : 'Silakan coba lagi.');
    }
  };

  const handlePasswordReset = async () => {
    if (!profile?.email) {
      showAlert('Alamat surel tidak tersedia', 'Alamat surel akun tidak dapat ditemukan untuk mengirim tautan pengaturan ulang.');
      return;
    }
    try {
      const { error } = await getSupabase().auth.resetPasswordForEmail(profile.email);
      if (error) throw error;
      showAlert('Surel terkirim', `Tautan pengaturan ulang kata sandi dikirim ke ${profile.email}.`);
    } catch (error) {
      showAlert('Gagal mengirim surel', error instanceof Error ? error.message : 'Silakan coba lagi.');
    }
  };

  const showHousingInformation = () => {
    setInfoModal({
      title: 'Informasi Kos',
      content: [
        `${translateText('Kos', language)}: ${profile?.boarding_house_name || translateText('Belum terhubung', language)}`,
        `${translateText('Kamar', language)}: ${profile?.room || translateText('Belum ditentukan', language)}`,
        `${translateText('Lantai', language)}: ${profile?.floor || translateText('Belum ditentukan', language)}`,
        '',
        translateText('Perubahan informasi kos hanya dapat dilakukan oleh pemilik/admin.', language),
      ].join('\n'),
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.headerBar}>
        <View style={styles.headerSpacer} />
        <Text style={styles.headerTitle}>Profil</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        <View style={styles.profileHero}>
          <View style={styles.avatarWrap}>
            <View style={styles.avatarCircle}>
              {profile?.avatarUrl ? (
                <Image source={{ uri: profile.avatarUrl }} style={styles.avatarPhoto} />
              ) : (
                <Text style={styles.avatarInitials}>{initials}</Text>
              )}
            </View>
            <TouchableOpacity
              style={styles.cameraButton}
              onPress={() => router.push({
                pathname: '/personal-information',
                params: { openPhotoOptions: '1' },
              })}
              accessibilityRole="button"
              accessibilityLabel="Ubah foto profil">
              <Camera size={19} color="#334155" />
            </TouchableOpacity>
          </View>
          <Text style={styles.profileName}>{displayName}</Text>
          <Text style={styles.profileEmail}>{profile?.email || 'Alamat surel belum tersedia'}</Text>
          <TouchableOpacity
            style={styles.editProfileBtn}
            onPress={() => router.push('/personal-information')}
            accessibilityRole="button">
            <Text style={styles.editProfileBtnText}>Ubah Profil</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.infoGroup}>
          <TouchableOpacity
            style={styles.referenceRow}
            onPress={() => router.push('/personal-information')}
            accessibilityRole="button">
            <View style={styles.menuIconBox}>
              <User size={19} color="#315E83" />
            </View>
            <Text style={styles.referenceRowLabel}>Informasi Pribadi</Text>
            <ChevronRight size={20} color="#64748B" />
          </TouchableOpacity>
          <View style={styles.referenceDivider} />
          <TouchableOpacity style={styles.referenceRow} onPress={showHousingInformation} accessibilityRole="button">
            <View style={styles.menuIconBox}>
              <Home size={19} color="#315E83" />
            </View>
            <Text style={styles.referenceRowLabel}>Informasi Kos</Text>
            <ChevronRight size={20} color="#64748B" />
          </TouchableOpacity>
        </View>

        {profileError ? <Text style={styles.profileError}>{profileError}</Text> : null}

        <View style={styles.menuContainer}>
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => setIsLanguageModalVisible(true)}
            accessibilityRole="button">
            <View style={styles.menuIconBox}>
              <Globe2 size={19} color="#315E83" />
            </View>
            <View style={styles.languageSummary}>
              <Text style={styles.menuTitle}>Bahasa &amp; Wilayah</Text>
              <Text style={styles.menuSubtitle}>{language === 'id' ? 'Bahasa Indonesia' : 'English'}</Text>
            </View>
            <ChevronRight size={20} color="#64748B" />
          </TouchableOpacity>
          <View style={styles.menuDivider} />
          <TouchableOpacity style={styles.menuRow} activeOpacity={0.7} onPress={handlePasswordReset}>
            <View style={styles.menuIconBox}>
              <KeyRound size={19} color="#315E83" />
            </View>
            <Text style={styles.menuTitle}>Ganti Kata Sandi</Text>
            <ChevronRight size={20} color="#64748B" />
          </TouchableOpacity>
          <View style={styles.menuDivider} />
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            onPress={() => showAlert('Bantuan & Tanya Jawab', '1. Jam Malam: Gerbang dikunci pkl 22.00.\n2. Pembayaran sewa paling lambat tgl 15 tiap bulan.\n3. Kendala fasilitas laporkan via menu Lapor Kerusakan.')}>
            <View style={styles.menuIconBox}>
              <HelpCircle size={19} color="#315E83" />
            </View>
            <Text style={styles.menuTitle}>Bantuan &amp; Tanya Jawab</Text>
            <ChevronRight size={20} color="#64748B" />
          </TouchableOpacity>
          <View style={styles.menuDivider} />
          <TouchableOpacity style={styles.menuRow} activeOpacity={0.7} onPress={handleLogout}>
            <View style={styles.logoutIconBox}>
              <LogOut size={19} color="#C73548" />
            </View>
            <Text style={styles.logoutTitle}>Keluar</Text>
            <ChevronRight size={20} color="#C73548" />
          </TouchableOpacity>
        </View>
        <View style={{ height: 100 }} />
      </ScrollView>

      <Modal
        visible={infoModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoModal(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.editModal}>
            <Text style={styles.modalTitle}>{infoModal?.title}</Text>
            <Text style={styles.infoModalContent}>{infoModal?.content}</Text>
            <TouchableOpacity
              style={styles.infoModalClose}
              onPress={() => setInfoModal(null)}
              accessibilityRole="button">
              <Text style={styles.saveEditText}>Tutup</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal
        visible={isLanguageModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsLanguageModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.editModal}>
            <Text style={styles.modalTitle}>Bahasa & Wilayah</Text>
            <Text style={styles.infoModalContent}>Pilih bahasa aplikasi</Text>
            {([
              ['id', 'Bahasa Indonesia'],
              ['en', 'English'],
            ] as const).map(([option, label]) => (
              <TouchableOpacity
                key={option}
                style={styles.referenceRow}
                onPress={() => void selectLanguage(option)}
                accessibilityRole="button"
                accessibilityState={{ selected: language === option }}>
                <Text style={styles.referenceRowLabel}>{label}</Text>
                {language === option ? <Check size={20} color="#2563EB" /> : null}
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={styles.infoModalClose}
              onPress={() => setIsLanguageModalVisible(false)}
              accessibilityRole="button">
              <Text style={styles.saveEditText}>Tutup</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Bottom Navigation */}
      <View style={styles.bottomNav}>
        <TouchableOpacity
          style={styles.navItem}
          activeOpacity={0.8}
          onPress={() => router.push('/home')}>
          <Home size={21} color="#64748B" />
          <Text style={styles.navLabel}>Beranda</Text>
        </TouchableOpacity>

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

        <TouchableOpacity style={styles.navItem} activeOpacity={0.8}>
          <User size={21} color="#2563EB" />
          <Text style={[styles.navLabel, styles.navLabelActive]}>Profil</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  headerBar: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    backgroundColor: '#FFFFFF',
  },
  backButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  headerSpacer: {
    width: 42,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 24,
    gap: 24,
    paddingBottom: 20,
  },
  profileHero: {
    alignItems: 'center',
    gap: 8,
    paddingTop: 2,
    paddingBottom: 2,
  },
  avatarWrap: {
    position: 'relative',
    marginBottom: 8,
  },
  avatarCircle: {
    width: 132,
    height: 132,
    borderRadius: 66,
    overflow: 'hidden',
    backgroundColor: '#E8F1FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPhoto: { width: '100%', height: '100%' },
  cameraButton: {
    position: 'absolute',
    right: 0,
    bottom: 1,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
  },
  avatarInitials: {
    fontSize: 36,
    fontWeight: '900',
    color: '#315E83',
  },
  profileName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  profileEmail: {
    fontSize: 15,
    color: '#64748B',
    textAlign: 'center',
  },
  editProfileBtn: {
    width: 210,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: '#16A34A',
  },
  editProfileBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  infoGroup: {
    backgroundColor: '#FFFFFF',
    borderRadius: 23,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  referenceRow: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 10,
  },
  referenceRowLabel: {
    flex: 1,
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '600',
  },
  referenceDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginLeft: 72,
  },
  profileError: {
    color: '#B45309',
    fontSize: 12,
    lineHeight: 18,
  },

  menuContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 23,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  menuRow: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 16,
  },
  menuIconBox: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: '#E8F1FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutIconBox: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: '#FDE4E7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  languageSummary: {
    flex: 1,
  },
  menuSubtitle: {
    marginTop: 3,
    color: '#64748B',
    fontSize: 12,
  },
  logoutTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#DC2626',
  },
  menuDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginLeft: 80,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  editModal: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  infoModalContent: {
    color: '#475569',
    fontSize: 14,
    lineHeight: 22,
  },
  infoModalClose: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    borderRadius: 10,
    backgroundColor: '#2563EB',
  },
  saveEditText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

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

