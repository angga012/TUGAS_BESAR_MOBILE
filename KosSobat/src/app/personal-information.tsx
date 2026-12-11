import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ArrowLeft, Camera, Edit2, ImagePlus } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput, TouchableOpacity } from '../components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  formatAddressParts,
  parseAddressParts,
  sanitizeAddressParts,
  sanitizeDigitsOnly,
  validateOriginAddress,
} from '../services/address';
import { getSupabase } from '../services/supabase';
import {
  createProfilePhotoSignedUrl,
  profilePhotoErrorMessage,
  uploadProfilePhoto,
} from '../services/profilePhoto';
import { loadCurrentResidentProfile, type ResidentProfile } from '../services/residentProfile';
import type { AddressPartsPayload } from '../services/supabaseAuth';

export default function PersonalInformationScreen() {
  const { openPhotoOptions } = useLocalSearchParams<{ openPhotoOptions?: string }>();
  const [profile, setProfile] = useState<ResidentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profileWarning, setProfileWarning] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [addressParts, setAddressParts] = useState<AddressPartsPayload>({
    street: '',
    rt: '',
    rw: '',
    village: '',
    district: '',
    city: '',
    province: '',
    postalCode: '',
  });
  const [editActivityStatus, setEditActivityStatus] = useState('');
  const [editInstitution, setEditInstitution] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isPhotoOptionsOpen, setIsPhotoOptionsOpen] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await loadCurrentResidentProfile();
      setProfile(result.profile);
      setProfileWarning(result.warning);
      setEditName(result.profile.name);
      setEditPhone(result.profile.phone ?? '');
      setAddressParts(parseAddressParts(result.profile.originAddress ?? ''));
      setEditActivityStatus(result.profile.activityStatus ?? '');
      setEditInstitution(result.profile.institution ?? '');
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Data profil gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (openPhotoOptions === '1' && profile && !loading) {
      setPhotoError(null);
      setIsPhotoOptionsOpen(true);
      router.setParams({ openPhotoOptions: undefined });
    }
  }, [openPhotoOptions, profile, loading]);

  const beginEditing = () => {
    if (!profile) return;
    setEditName(profile.name);
    setEditPhone(profile.phone ?? '');
    setAddressParts(parseAddressParts(profile.originAddress ?? ''));
    setEditActivityStatus(profile.activityStatus ?? '');
    setEditInstitution(profile.institution ?? '');
    setEditError(null);
    setIsEditing(true);
  };

  const cancelEditing = () => {
    if (profile) {
      setEditName(profile.name);
      setEditPhone(profile.phone ?? '');
      setAddressParts(parseAddressParts(profile.originAddress ?? ''));
      setEditActivityStatus(profile.activityStatus ?? '');
      setEditInstitution(profile.institution ?? '');
    }
    setEditError(null);
    setIsEditing(false);
  };

  const saveProfile = async () => {
    const name = editName.trim();
    const phone = editPhone.trim();
    const activityStatus = editActivityStatus.trim();
    if (!name || !phone || !activityStatus) {
      setEditError('Nama, nomor telepon, dan pekerjaan wajib diisi.');
      return;
    }
    const addressError = validateOriginAddress(addressParts);
    if (addressError) {
      setEditError(addressError);
      return;
    }
    const originAddress = formatAddressParts(sanitizeAddressParts(addressParts));

    setIsSaving(true);
    setEditError(null);
    try {
      const institution = editInstitution.trim();
      const { error } = await getSupabase().auth.updateUser({
        data: {
          name,
          phone,
          origin_address: originAddress,
          activity_status: activityStatus,
          institution,
        },
      });
      if (error) throw error;
      setProfile((current) => current ? {
        ...current,
        name,
        phone,
        originAddress,
        activityStatus,
        institution: institution || null,
      } : current);
      setIsEditing(false);
      setSaveNotice('Informasi pribadi berhasil diperbarui.');
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Profil gagal disimpan. Silakan coba lagi.');
    } finally {
      setIsSaving(false);
    }
  };

  const chooseProfilePhoto = async (source: 'camera' | 'gallery') => {
    setPhotoError(null);
    const currentProfile = profile;
    if (!currentProfile) {
      setPhotoError('Informasi akun belum tersedia. Muat ulang halaman lalu coba lagi.');
      return;
    }

    try {
      let result: ImagePicker.ImagePickerResult;
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setPhotoError(permission.canAskAgain
            ? 'Izinkan akses kamera untuk mengambil foto profil.'
            : 'Aktifkan izin kamera KosSobat melalui Pengaturan perangkat.');
          return;
        }
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.8,
        });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.8,
        });
      }

      const asset = result.assets?.[0];
      if (result.canceled || !asset) {
        setIsPhotoOptionsOpen(false);
        return;
      }

      setIsUploadingPhoto(true);
      const path = await uploadProfilePhoto(currentProfile.id, { uri: asset.uri, mimeType: asset.mimeType });
      const { error } = await getSupabase().auth.updateUser({ data: { avatar_path: path } });
      if (error) throw error;

      const avatarUrl = await createProfilePhotoSignedUrl(path);
      setProfile((current) => current ? { ...current, avatarPath: path, avatarUrl } : current);
      setIsPhotoOptionsOpen(false);
      setSaveNotice('Foto profil berhasil diperbarui.');
    } catch (error) {
      setPhotoError(profilePhotoErrorMessage(error));
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const displayName = profile?.name || 'Nama belum tersedia';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'P';

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')}
          accessibilityRole="button"
          accessibilityLabel="Kembali">
          <ArrowLeft size={21} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Informasi Pribadi</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <View style={styles.state}>
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.muted}>Memuat informasi penghuni...</Text>
        </View>
      ) : loadError ? (
        <View style={styles.state}>
          <Text style={styles.error}>{loadError}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => void loadProfile()} accessibilityRole="button">
            <Text style={styles.retryText}>Coba lagi</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {profileWarning ? <Text style={styles.warning}>{profileWarning}</Text> : null}
          <View style={styles.profileHeader}>
            <View style={styles.avatarWrap}>
              <View style={styles.avatar}>
                {profile?.avatarUrl ? (
                  <Image source={{ uri: profile.avatarUrl }} style={styles.avatarPhoto} />
                ) : (
                  <Text style={styles.avatarText}>{initials}</Text>
                )}
              </View>
              <TouchableOpacity
                style={styles.photoButton}
                onPress={() => {
                  setPhotoError(null);
                  setIsPhotoOptionsOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Ubah foto profil">
                <Camera size={16} color="#0F172A" />
              </TouchableOpacity>
            </View>
            <View style={styles.profileSummary}>
              <Text style={styles.name}>{displayName}</Text>
              <Text style={styles.email}>{profile?.email || 'Alamat surel belum tersedia'}</Text>
            </View>
          </View>

          <View style={styles.detailsCard}>
            <PersonalInfoField label="Nama lengkap" value={isEditing ? editName : profile?.name || ''} onChangeText={isEditing ? setEditName : undefined} />
            <PersonalInfoField label="Alamat surel" value={profile?.email || ''} />
            <PersonalInfoField label="Nomor telepon" value={isEditing ? editPhone : profile?.phone || ''} onChangeText={isEditing ? setEditPhone : undefined} keyboardType="phone-pad" />
            {isEditing ? (
              <>
                <View style={styles.addressSection}>
                  <Text style={styles.addressTitle}>Alamat Asal</Text>
                  <AddressPartInput
                    label="Jalan / No. Rumah"
                    value={addressParts.street}
                    onChangeText={(street) => setAddressParts((current) => ({ ...current, street }))}
                    placeholder="Contoh: Jl. Pasangrahan No. 12"
                  />
                  <View style={styles.addressTwoColumns}>
                    <AddressPartInput
                      label="RT"
                      value={addressParts.rt}
                      onChangeText={(rt) => setAddressParts((current) => ({ ...current, rt: sanitizeDigitsOnly(rt, 3) }))}
                      placeholder="002"
                      keyboardType="number-pad"
                      maxLength={3}
                      flex
                    />
                    <AddressPartInput
                      label="RW"
                      value={addressParts.rw}
                      onChangeText={(rw) => setAddressParts((current) => ({ ...current, rw: sanitizeDigitsOnly(rw, 3) }))}
                      placeholder="003"
                      keyboardType="number-pad"
                      maxLength={3}
                      flex
                    />
                  </View>
                  <AddressPartInput
                    label="Desa / Kelurahan"
                    value={addressParts.village}
                    onChangeText={(village) => setAddressParts((current) => ({ ...current, village }))}
                  />
                  <AddressPartInput
                    label="Kecamatan"
                    value={addressParts.district}
                    onChangeText={(district) => setAddressParts((current) => ({ ...current, district }))}
                  />
                  <AddressPartInput
                    label="Kabupaten / Kota"
                    value={addressParts.city}
                    onChangeText={(city) => setAddressParts((current) => ({ ...current, city }))}
                  />
                  <AddressPartInput
                    label="Provinsi"
                    value={addressParts.province}
                    onChangeText={(province) => setAddressParts((current) => ({ ...current, province }))}
                  />
                  <AddressPartInput
                    label="Kode Pos (opsional)"
                    value={addressParts.postalCode ?? ''}
                    onChangeText={(postalCode) => setAddressParts((current) => ({ ...current, postalCode: sanitizeDigitsOnly(postalCode, 5) }))}
                    placeholder="Contoh: 65141"
                    keyboardType="number-pad"
                    maxLength={5}
                  />
                </View>
                <PersonalInfoField label="Pekerjaan" value={editActivityStatus} onChangeText={setEditActivityStatus} />
                <PersonalInfoField label="Instansi" value={editInstitution} onChangeText={setEditInstitution} isLast />
              </>
            ) : (
              <>
                <PersonalInfoField label="Alamat asal" value={profile?.originAddress || ''} />
                <PersonalInfoField label="Pekerjaan" value={profile?.activityStatus || ''} />
                <PersonalInfoField label="Instansi" value={profile?.institution || ''} isLast />
              </>
            )}
          </View>

          {editError ? <Text style={styles.error}>{editError}</Text> : null}
          {isEditing ? (
            <View style={styles.formActions}>
              <TouchableOpacity style={styles.cancelFormButton} onPress={cancelEditing} disabled={isSaving}>
                <Text style={styles.cancelFormText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveFormButton} onPress={() => void saveProfile()} disabled={isSaving}>
                {isSaving ? <ActivityIndicator color="#FFFFFF" /> : null}
                <Text style={styles.editButtonText}>{isSaving ? 'Menyimpan...' : 'Simpan'}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.editButton} onPress={beginEditing} accessibilityRole="button">
              <Edit2 size={17} color="#FFFFFF" />
              <Text style={styles.editButtonText}>Ubah Profil</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}

      <Modal
        visible={isPhotoOptionsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!isUploadingPhoto) setIsPhotoOptionsOpen(false);
        }}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Foto Profil</Text>
            <Text style={styles.noticeText}>Pilih kamera untuk mengambil foto atau galeri untuk memilih foto yang sudah ada.</Text>
            <TouchableOpacity
              style={styles.photoOption}
              onPress={() => void chooseProfilePhoto('camera')}
              disabled={isUploadingPhoto}>
              <Camera size={19} color="#2563EB" />
              <Text style={styles.photoOptionText}>Ambil foto dengan kamera</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.photoOption}
              onPress={() => void chooseProfilePhoto('gallery')}
              disabled={isUploadingPhoto}>
              <ImagePlus size={19} color="#2563EB" />
              <Text style={styles.photoOptionText}>Pilih dari galeri</Text>
            </TouchableOpacity>
            {isUploadingPhoto ? <ActivityIndicator color="#2563EB" /> : null}
            {photoError ? <Text style={styles.error}>{photoError}</Text> : null}
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => setIsPhotoOptionsOpen(false)}
              disabled={isUploadingPhoto}>
              <Text style={styles.cancelText}>Batal</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal
        visible={saveNotice !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSaveNotice(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Profil diperbarui</Text>
            <Text style={styles.noticeText}>{saveNotice}</Text>
            <TouchableOpacity style={styles.saveButton} onPress={() => setSaveNotice(null)} accessibilityRole="button">
              <Text style={styles.saveText}>Tutup</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function PersonalInfoField({
  label,
  value,
  onChangeText,
  isLast = false,
  keyboardType = 'default',
}: {
  label: string;
  value: string;
  onChangeText?: (value: string) => void;
  isLast?: boolean;
  keyboardType?: 'default' | 'phone-pad';
}) {
  return (
    <View style={[styles.detailRow, isLast && styles.lastDetailRow]}>
      <Text style={styles.detailLabel}>{label}</Text>
      {onChangeText ? (
        <TextInput
          style={styles.detailInput}
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          placeholder="Belum diisi"
          placeholderTextColor="#94A3B8"
          accessibilityLabel={label}
        />
      ) : (
        <Text style={styles.detailValue}>{value || 'Belum diisi'}</Text>
      )}
    </View>
  );
}

function AddressPartInput({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  maxLength,
  flex = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'number-pad';
  maxLength?: number;
  flex?: boolean;
}) {
  return (
    <View style={[styles.addressInputGroup, flex && styles.addressInputFlex]}>
      <Text style={styles.detailLabel}>{label}</Text>
      <TextInput
        style={styles.detailInput}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        maxLength={maxLength}
        placeholder={placeholder ?? label}
        placeholderTextColor="#94A3B8"
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
  },
  backButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: '#F1F5F9',
  },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '800', color: '#0F172A' },
  headerSpacer: { width: 42 },
  content: { padding: 22, gap: 20, paddingBottom: 32 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8 },
  avatar: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 36,
    backgroundColor: '#DBEAFE',
    overflow: 'hidden',
  },
  avatarWrap: { position: 'relative' },
  avatarPhoto: { width: '100%', height: '100%' },
  avatarText: { color: '#1E40AF', fontSize: 22, fontWeight: '900' },
  photoButton: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
  },
  profileSummary: { flex: 1, gap: 5 },
  name: { color: '#0F172A', fontSize: 18, fontWeight: '800' },
  email: { color: '#64748B', fontSize: 13 },
  detailsCard: {
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 18,
  },
  detailRow: { paddingVertical: 10, gap: 5, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  lastDetailRow: { borderBottomWidth: 0 },
  detailLabel: { color: '#64748B', fontSize: 12, fontWeight: '600' },
  detailValue: { color: '#0F172A', fontSize: 14, lineHeight: 20, fontWeight: '700' },
  detailInput: {
    minHeight: 38,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 9,
    color: '#0F172A',
    fontSize: 14,
    backgroundColor: '#FFFFFF',
  },
  addressSection: { gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  addressTitle: { color: '#0F172A', fontSize: 14, fontWeight: '800' },
  addressInputGroup: { gap: 5 },
  addressInputFlex: { flex: 1 },
  addressTwoColumns: { flexDirection: 'row', gap: 10 },
  editButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    backgroundColor: '#16A34A',
  },
  editButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  formActions: { flexDirection: 'row', gap: 10 },
  cancelFormButton: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  cancelFormText: { color: '#475569', fontSize: 14, fontWeight: '800' },
  saveFormButton: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: '#16A34A',
  },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  muted: { color: '#64748B', fontSize: 13 },
  error: { color: '#B91C1C', fontSize: 13, lineHeight: 20, textAlign: 'center' },
  warning: { color: '#B45309', fontSize: 12, lineHeight: 18 },
  retryButton: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: '#2563EB' },
  retryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
  },
  modalCard: { padding: 20, gap: 12, borderRadius: 18, backgroundColor: '#FFFFFF' },
  modalTitle: { color: '#0F172A', fontSize: 17, fontWeight: '800' },
  input: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    color: '#0F172A',
    fontSize: 14,
  },
  photoOption: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
  },
  photoOptionText: { color: '#0F172A', fontSize: 14, fontWeight: '700' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  cancelButton: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#F1F5F9' },
  cancelText: { color: '#475569', fontSize: 13, fontWeight: '700' },
  saveButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: '#2563EB',
  },
  saveText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  noticeText: { color: '#475569', fontSize: 14, lineHeight: 21 },
});
