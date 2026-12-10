import { router } from 'expo-router';
import {
  Bell,
  Building2,
  CheckCircle2,
  ChevronRight,
  DoorOpen,
  Edit2,
  HelpCircle,
  Home,
  KeyRound,
  LogOut,
  Mail,
  MessageSquare,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';
import { unregisterPushNotificationsAsync } from '../services/notification';

type ResidentProfile = {
  id: string;
  name: string;
  phone: string | null;
  role: string;
  room: string | null;
  floor: string | null;
  boarding_house_name: string | null;
  created_at: string;
  email: string;
  activityStatus: string | null;
  institution: string | null;
};

export default function ProfileScreen() {
  const [profile, setProfile] = useState<ResidentProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isEditingHousing, setIsEditingHousing] = useState(false);
  const [isSavingHousing, setIsSavingHousing] = useState(false);
  const [housingName, setHousingName] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [floorNumber, setFloorNumber] = useState('');

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      try {
        const supabase = getSupabase();
        const { data: authResult, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        const user = authResult.user;
        if (!user) throw new Error('Sesi akun tidak ditemukan. Silakan masuk kembali.');

        const { data, error } = await supabase
          .from('profiles')
          .select('id, name, phone, role, room, floor, boarding_house_name, created_at')
          .eq('id', user.id)
          .maybeSingle();

        if (active) {
          const nextProfile = {
            id: data?.id ?? user.id,
            name: data?.name ?? user.user_metadata?.name ?? user.email?.split('@')[0] ?? 'Nama belum tersedia',
            phone: data?.phone ?? user.user_metadata?.phone ?? null,
            role: data?.role ?? user.user_metadata?.role ?? 'penghuni',
            room: user.user_metadata?.room ?? data?.room ?? null,
            floor: user.user_metadata?.floor ?? data?.floor ?? null,
            boarding_house_name: user.user_metadata?.boarding_house_name ?? data?.boarding_house_name ?? null,
            created_at: data?.created_at ?? user.created_at,
            email: user.email ?? '',
            activityStatus: user.user_metadata?.activity_status ?? null,
            institution: user.user_metadata?.institution ?? null,
          };
          setProfile(nextProfile);
          setHousingName(nextProfile.boarding_house_name ?? '');
          setRoomNumber(nextProfile.room ?? '');
          setFloorNumber(nextProfile.floor ?? '');
        }
        if (error && active) setProfileError('Data kamar belum dapat dimuat. Data diri akun ditampilkan dari pendaftaran.');
      } catch (error) {
        if (active) setProfileError(error instanceof Error ? error.message : 'Data profil gagal dimuat.');
      }
    };
    loadProfile();
    return () => { active = false; };
  }, []);

  const displayName = profile?.name || 'Nama belum tersedia';
  const initials = displayName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'P';
  const joinedDate = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })
    : 'Belum tersedia';
  const facilities = ['Parkiran', 'WC Bersama', 'Dapur', 'Wifi & Air', 'Kasur, Lemari, & Bantal'];

  const handleLogout = async () => {
    try {
      await unregisterPushNotificationsAsync();
      const { error } = await getSupabase().auth.signOut();
      if (error) throw error;
      router.replace('/');
    } catch (error) {
      Alert.alert('Gagal keluar', error instanceof Error ? error.message : 'Silakan coba lagi.');
    }
  };

  const handlePasswordReset = async () => {
    if (!profile?.email) {
      Alert.alert('Email tidak tersedia', 'Email akun tidak dapat ditemukan untuk mengirim tautan reset.');
      return;
    }
    try {
      const { error } = await getSupabase().auth.resetPasswordForEmail(profile.email);
      if (error) throw error;
      Alert.alert('Email terkirim', `Tautan reset kata sandi dikirim ke ${profile.email}.`);
    } catch (error) {
      Alert.alert('Gagal mengirim email', error instanceof Error ? error.message : 'Silakan coba lagi.');
    }
  };

  const handleSaveHousing = async () => {
    setIsSavingHousing(true);
    try {
      const values = {
        boarding_house_name: housingName.trim() || null,
        room: roomNumber.trim() || null,
        floor: floorNumber.trim() || null,
      };
      const { error } = await getSupabase().auth.updateUser({ data: values });
      if (error) throw error;
      setProfile((current) => current ? { ...current, ...values } : current);
      setIsEditingHousing(false);
      Alert.alert('Tersimpan', 'Informasi hunian berhasil diperbarui.');
    } catch (error) {
      Alert.alert('Gagal menyimpan', error instanceof Error ? error.message : 'Silakan coba lagi.');
    } finally {
      setIsSavingHousing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Top Header */}
      <View style={styles.headerBar}>
        <View style={styles.headerLeft}>
          <View style={styles.miniLogoBox}>
            <Building2 size={20} color="#FFFFFF" />
          </View>
          <Text style={styles.headerTitle}>Profil</Text>
        </View>

        <View style={styles.headerRightActions}>
          <TouchableOpacity
            style={styles.circleBtn}
            activeOpacity={0.7}
            onPress={() => router.push('/notifications' as any)}>
            <Bell size={18} color="#0F172A" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.profileBtn}
            activeOpacity={0.7}
            onPress={() => Alert.alert('Profil', `Akun aktif: ${displayName}`)}>
            <User size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* 1. Main Profile Card */}
        <View style={styles.profileCard}>
          <View style={styles.profileHeaderRow}>
            <View style={styles.avatarWrap}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarInitials}>{initials}</Text>
              </View>
            </View>

            <View style={styles.profileNameMeta}>
              <Text style={styles.profileName}>{displayName}</Text>
              <View style={styles.subMetaRow}>
                <ShieldCheck size={13} color="#2563EB" />
                <Text style={styles.subMetaText}>Terdaftar sejak {joinedDate}</Text>
              </View>
              <View style={styles.contactItemRow}>
                <Phone size={12} color="#64748B" />
                <Text style={styles.contactItemText}>{profile?.phone || 'Nomor telepon belum diisi'}</Text>
              </View>
              <View style={styles.contactItemRow}>
                <Mail size={12} color="#64748B" />
                <Text style={styles.contactItemText}>{profile?.email || 'Email belum tersedia'}</Text>
              </View>
              <View style={styles.contactItemRow}>
                <Building2 size={12} color="#64748B" />
                <Text style={styles.contactItemText}>
                  {profile?.activityStatus === 'mahasiswa' ? 'Mahasiswa' : profile?.activityStatus === 'karyawan' ? 'Karyawan' : 'Status aktivitas belum diisi'}
                  {profile?.institution ? ` · ${profile.institution}` : ''}
                </Text>
              </View>
            </View>

            <View style={styles.aktifPill}>
              <Text style={styles.aktifPillText}>Aktif</Text>
            </View>
          </View>

        </View>

        <View style={styles.roomDetailCard}>
          <View style={styles.roomDetailHeader}>
            <View style={styles.roomIconBox}><DoorOpen size={19} color="#2563EB" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.roomDetailTitle}>Informasi Hunian</Text>
              <Text style={styles.roomDetailSub}>Data kamar yang tercatat pada akun</Text>
            </View>
          </View>
          <View style={styles.roomNumberHighlight}>
            <Text style={styles.roomHighlightText}>{profile?.room ? `Kamar ${profile.room}` : 'Kamar belum ditentukan'}</Text>
            <Text style={styles.roomDetailSub}>{profile?.boarding_house_name || 'Nama kos belum terhubung'}</Text>
            <Text style={styles.roomDetailSub}>{profile?.floor ? `Lantai ${profile.floor}` : 'Lantai belum ditentukan'}</Text>
          </View>
          {isEditingHousing ? (
            <View style={styles.housingForm}>
              <TextInput style={styles.housingInput} placeholder="Nama kos" placeholderTextColor="#94A3B8" value={housingName} onChangeText={setHousingName} />
              <View style={styles.housingInputRow}>
                <TextInput style={[styles.housingInput, { flex: 1 }]} placeholder="Nomor kamar" placeholderTextColor="#94A3B8" value={roomNumber} onChangeText={setRoomNumber} />
                <TextInput style={[styles.housingInput, { width: 100 }]} placeholder="Lantai" placeholderTextColor="#94A3B8" value={floorNumber} onChangeText={setFloorNumber} />
              </View>
              <View style={styles.housingActions}>
                <TouchableOpacity style={styles.housingCancelButton} onPress={() => setIsEditingHousing(false)} disabled={isSavingHousing}>
                  <Text style={styles.housingCancelText}>Batal</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.housingSaveButton} onPress={handleSaveHousing} disabled={isSavingHousing}>
                  <Text style={styles.housingSaveText}>{isSavingHousing ? 'Menyimpan…' : 'Simpan'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity style={styles.housingEditButton} onPress={() => setIsEditingHousing(true)}>
              <Edit2 size={15} color="#2563EB" />
              <Text style={styles.housingEditText}>
                {profile?.room || profile?.floor || profile?.boarding_house_name ? 'Ubah Informasi Hunian' : 'Lengkapi Informasi Hunian'}
              </Text>
            </TouchableOpacity>
          )}
          <View style={styles.facilitySection}>
            <Text style={styles.facilityHeading}>Fasilitas Hunian</Text>
            <View style={styles.facilityGrid}>
              {facilities.map((facility) => (
                <View key={facility} style={styles.facilityCard}>
                  <View style={styles.facilityCheck}><CheckCircle2 size={16} color="#15803D" /></View>
                  <Text style={styles.facilityCardText}>{facility}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
        {profileError && <Text style={styles.profileError}>{profileError}</Text>}

        {/* 3. Settings & Account Menu Items */}
        <View style={styles.menuContainer}>
          {/* Ganti Password */}
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            onPress={handlePasswordReset}>
            <View style={styles.menuIconBox}>
              <KeyRound size={17} color="#2563EB" />
            </View>
            <View style={styles.menuTextWrap}>
              <Text style={styles.menuTitle}>Ganti Password</Text>
              <Text style={styles.menuSub}>Perbarui kata sandi akun portal</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.menuDivider} />

          {/* Bantuan & FAQ */}
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            onPress={() =>
              Alert.alert(
                'Bantuan & FAQ',
                '1. Jam Malam: Gerbang dikunci pkl 22.00.\n2. Pembayaran sewa paling lambat tgl 15 tiap bulan.\n3. Kendala fasilitas laporkan via menu Lapor Kerusakan.'
              )
            }>
            <View style={styles.menuIconBox}>
              <HelpCircle size={17} color="#2563EB" />
            </View>
            <View style={styles.menuTextWrap}>
              <Text style={styles.menuTitle}>Bantuan & FAQ</Text>
              <Text style={styles.menuSub}>Tata tertib kos & panduan kendala</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.menuDivider} />

          {/* Keluar (Logout) */}
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            onPress={handleLogout}>
            <View style={styles.logoutIconBox}>
              <LogOut size={17} color="#DC2626" />
            </View>
            <View style={styles.menuTextWrap}>
              <Text style={styles.logoutTitle}>Keluar (Logout)</Text>
              <Text style={styles.menuSub}>Akhiri sesi di perangkat ini</Text>
            </View>
            <ChevronRight size={18} color="#DC2626" />
          </TouchableOpacity>
        </View>

        <View style={{ height: 90 }} />
      </ScrollView>

      {/* Bottom Navigation */}
      <View style={styles.bottomNav}>
        <TouchableOpacity
          style={styles.navItem}
          activeOpacity={0.8}
          onPress={() => router.push('/home')}>
          <Home size={21} color="#64748B" />
          <Text style={styles.navLabel}>Home</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.navItem}
          activeOpacity={0.8}
          onPress={() => router.push('/forum')}>
          <View style={{ position: 'relative' }}>
            <MessageSquare size={21} color="#64748B" />
          </View>
          <Text style={styles.navLabel}>Forum</Text>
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
    backgroundColor: '#F8FAFC',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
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
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#1E40AF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBadgeDot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EF4444',
  },
  profileBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#1E40AF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 16,
  },

  // 1. Profile Card
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 16,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 2,
  },
  profileHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 20,
    fontWeight: '900',
    color: '#1E40AF',
  },
  verifiedBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#2563EB',
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  profileNameMeta: {
    flex: 1,
    gap: 3,
  },
  profileName: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  subMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 2,
  },
  subMetaText: {
    fontSize: 11,
    color: '#2563EB',
    fontWeight: '600',
  },
  contactItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  contactItemText: {
    fontSize: 11,
    color: '#64748B',
  },
  aktifPill: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  aktifPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1E40AF',
  },
  profileActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  editProfileBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    paddingVertical: 12,
    borderRadius: 12,
    gap: 6,
  },
  editProfileBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  qrBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // 2. Room Detail Card
  roomDetailCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 2,
  },
  roomDetailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  roomIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomDetailTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  roomDetailSub: {
    fontSize: 11,
    color: '#64748B',
  },
  floorPill: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  floorPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
  },
  roomNumberHighlight: {
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  roomHighlightText: {
    fontSize: 15,
    fontWeight: '900',
    color: '#1E40AF',
  },
  metaTwoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  metaColBox: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  metaColHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaColTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  metaColVal: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
  },
  metaColBlue: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2563EB',
    marginTop: 2,
  },
  metaColLink: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2563EB',
    marginTop: 2,
  },

  // Facility tags
  facilitySection: {
    gap: 8,
    marginTop: 4,
  },
  facilityGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  facilityCard: {
    width: '48%',
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  facilityCheck: {
    width: 26,
    height: 26,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DCFCE7',
  },
  facilityCardText: {
    flex: 1,
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    color: '#334155',
  },
  profileError: {
    marginHorizontal: 4,
    color: '#B45309',
    fontSize: 12,
    lineHeight: 18,
  },
  housingForm: {
    gap: 9,
  },
  housingInputRow: {
    flexDirection: 'row',
    gap: 9,
  },
  housingInput: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    color: '#0F172A',
    fontSize: 13,
  },
  housingActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 9,
  },
  housingCancelButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  housingCancelText: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '700',
  },
  housingSaveButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#2563EB',
  },
  housingSaveText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  housingEditButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
  },
  housingEditText: {
    color: '#1D4ED8',
    fontSize: 12,
    fontWeight: '700',
  },
  facilityHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  facilityTagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tagPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  tagPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1E40AF',
  },

  // 3. Menu items
  menuContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  menuIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTextWrap: {
    flex: 1,
    gap: 2,
  },
  menuTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  logoutTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#DC2626',
  },
  menuSub: {
    fontSize: 11,
    color: '#64748B',
  },
  menuDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginLeft: 64,
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalBox: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    gap: 14,
    alignItems: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalDesc: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  pinCodeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  pinCodeText: {
    fontSize: 26,
    fontWeight: '900',
    color: '#1E40AF',
    letterSpacing: 4,
  },
  modalSubInfo: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 16,
  },
  qrDisplayBox: {
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    gap: 8,
  },
  qrIdText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#2563EB',
  },
  closeModalBtn: {
    width: '100%',
    backgroundColor: '#2563EB',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  closeModalBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },

  // Bottom Navigation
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

