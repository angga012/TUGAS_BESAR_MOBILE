import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  Edit2,
  Globe2,
  HelpCircle,
  Home,
  ImagePlus,
  KeyRound,
  LogOut,
  MessageSquare,
  User,
  Users,
} from 'lucide-react-native';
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
import { BlueBadge } from '../components/BlueBadge';
import { Text, TextInput, TouchableOpacity } from '../components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useUnreadMessages } from '../hooks/useUnreadMessages';
import {
  createProfilePhotoSignedUrl,
  profilePhotoErrorMessage,
  uploadProfilePhoto,
} from '../services/profilePhoto';
import { getSupabase } from '../services/supabase';
import { useLanguage, useLocalizedAlert } from '../services/localization';
import type { AppLanguage } from '../services/localization';
import { verifySingleOwnerSession } from '../services/supabaseAuth';
import { unregisterPushNotificationsAsync } from '../services/notification';

type OwnerPropertyType = 'putra' | 'putri' | 'campur';

type OwnerProperty = {
  id: string;
  name: string;
  address: string;
  type: OwnerPropertyType;
  room_count: number;
  floor_count: number;
};

export default function OwnerProfileScreen() {
  const { language, changeLanguage } = useLanguage();
  const showAlert = useLocalizedAlert();
  const { unreadCount: unreadChatCount } = useUnreadMessages();
  const [ownerId, setOwnerId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [property, setProperty] = useState<OwnerProperty | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [isPersonalInfoVisible, setIsPersonalInfoVisible] = useState(false);
  const [isPersonalInfoEditing, setIsPersonalInfoEditing] = useState(false);
  const [isHousingInfoVisible, setIsHousingInfoVisible] = useState(false);
  const [isHousingInfoEditing, setIsHousingInfoEditing] = useState(false);
  const [isSavingHousingInfo, setIsSavingHousingInfo] = useState(false);
  const [housingInfoError, setHousingInfoError] = useState<string | null>(null);
  const [editPropertyName, setEditPropertyName] = useState('');
  const [editPropertyAddress, setEditPropertyAddress] = useState('');
  const [editPropertyType, setEditPropertyType] = useState<OwnerPropertyType>('campur');
  const [editRoomCount, setEditRoomCount] = useState('');
  const [editFloorCount, setEditFloorCount] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isPhotoOptionsOpen, setIsPhotoOptionsOpen] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isLanguageModalVisible, setIsLanguageModalVisible] = useState(false);
  const [infoModal, setInfoModal] = useState<{ title: string; content: string } | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { supabase, user, ownerName, ownerPhone } = await verifySingleOwnerSession();
      const { data: propertyData, error: propertyError } = await supabase
        .from('properties')
        .select('id, name, address, type, room_count, floor_count')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (propertyError) throw propertyError;

      const avatarPath = typeof user.user_metadata?.avatar_path === 'string'
        ? user.user_metadata.avatar_path
        : null;
      let signedAvatarUrl: string | null = null;
      if (avatarPath) {
        try {
          signedAvatarUrl = await createProfilePhotoSignedUrl(avatarPath);
          setPhotoError(null);
        } catch (photoLoadError) {
          setPhotoError(profilePhotoErrorMessage(photoLoadError));
        }
      }

      setOwnerId(user.id);
      setName(ownerName);
      setEditName(ownerName);
      setEmail(user.email ?? '');
      setPhone(ownerPhone);
      setEditPhone(ownerPhone);
      setProperty(propertyData);
      setAvatarUrl(signedAvatarUrl);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Profil gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'P';

  const openEditProfile = () => {
    setEditName(name);
    setEditPhone(phone);
    setEditError(null);
    setIsEditModalVisible(true);
  };

  const saveProfile = async () => {
    const cleanName = editName.trim();
    const cleanPhone = editPhone.trim();
    if (!cleanName) {
      setEditError('Nama lengkap wajib diisi.');
      return;
    }

    setIsSaving(true);
    setEditError(null);
    try {
      const { data, error: updateError } = await getSupabase()
        .from('profiles')
        .update({ name: cleanName, phone: cleanPhone || null })
        .eq('id', ownerId)
        .select('id')
        .maybeSingle();
      if (updateError) throw updateError;
      if (!data) throw new Error('Profil pemilik tidak ditemukan.');

      setName(cleanName);
      setPhone(cleanPhone);
      setIsEditModalVisible(false);
      setIsPersonalInfoEditing(false);
    } catch (saveError) {
      setEditError(saveError instanceof Error ? saveError.message : 'Profil gagal diperbarui. Silakan coba lagi.');
    } finally {
      setIsSaving(false);
    }
  };

  const chooseProfilePhoto = async (source: 'camera' | 'gallery') => {
    setPhotoError(null);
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
      const path = await uploadProfilePhoto(ownerId, { uri: asset.uri, mimeType: asset.mimeType });
      const { error: updateError } = await getSupabase().auth.updateUser({ data: { avatar_path: path } });
      if (updateError) throw updateError;

      const signedUrl = await createProfilePhotoSignedUrl(path);
      setAvatarUrl(signedUrl);
      setIsPhotoOptionsOpen(false);
    } catch (photoUploadError) {
      setPhotoError(profilePhotoErrorMessage(photoUploadError));
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const selectLanguage = async (nextLanguage: AppLanguage) => {
    try {
      await changeLanguage(nextLanguage);
      setIsLanguageModalVisible(false);
    } catch (languageError) {
      showAlert(
        'Bahasa gagal diubah',
        languageError instanceof Error ? languageError.message : 'Pilihan bahasa tidak dapat disimpan.',
      );
    }
  };

  const openPersonalInformation = () => {
    setEditName(name);
    setEditPhone(phone);
    setEditError(null);
    setIsPersonalInfoEditing(false);
    setIsPersonalInfoVisible(true);
  };

  const cancelPersonalInfoEditing = () => {
    setEditName(name);
    setEditPhone(phone);
    setEditError(null);
    setIsPersonalInfoEditing(false);
  };

  const openHousingInformation = () => {
    setHousingInfoError(null);
    setIsHousingInfoEditing(false);
    if (property) {
      setEditPropertyName(property.name);
      setEditPropertyAddress(property.address);
      setEditPropertyType(property.type);
      setEditRoomCount(String(property.room_count));
      setEditFloorCount(String(property.floor_count));
    }
    setIsHousingInfoVisible(true);
  };

  const beginHousingInfoEditing = () => {
    if (!property) return;
    setHousingInfoError(null);
    setEditPropertyName(property.name);
    setEditPropertyAddress(property.address);
    setEditPropertyType(property.type);
    setEditRoomCount(String(property.room_count));
    setEditFloorCount(String(property.floor_count));
    setIsHousingInfoEditing(true);
  };

  const cancelHousingInfoEditing = () => {
    if (property) {
      setEditPropertyName(property.name);
      setEditPropertyAddress(property.address);
      setEditPropertyType(property.type);
      setEditRoomCount(String(property.room_count));
      setEditFloorCount(String(property.floor_count));
    }
    setHousingInfoError(null);
    setIsHousingInfoEditing(false);
  };

  const saveHousingInformation = async () => {
    if (!property) return;

    const cleanName = editPropertyName.trim();
    const cleanAddress = editPropertyAddress.trim();
    if (!cleanName || !cleanAddress) {
      setHousingInfoError('Nama dan alamat kos wajib diisi.');
      return;
    }

    if (!/^\d+$/.test(editRoomCount) || !/^\d+$/.test(editFloorCount)) {
      setHousingInfoError('Jumlah kamar dan lantai harus berupa bilangan bulat nol atau lebih.');
      return;
    }

    const roomCount = Number(editRoomCount);
    const floorCount = Number(editFloorCount);
    if (!Number.isSafeInteger(roomCount) || !Number.isSafeInteger(floorCount)) {
      setHousingInfoError('Jumlah kamar dan lantai tidak valid.');
      return;
    }

    setIsSavingHousingInfo(true);
    setHousingInfoError(null);
    try {
      if (roomCount !== property.room_count || floorCount !== property.floor_count) {
        const supabase = getSupabase();
        const [{ data: rooms, error: roomsError }, { data: residents, error: residentsError }] = await Promise.all([
          supabase.from('property_rooms').select('number, floor').eq('property_id', property.id),
          supabase.from('resident_details').select('room, floor').eq('property_id', property.id),
        ]);
        if (roomsError) throw roomsError;
        if (residentsError) throw residentsError;
        if (roomCount < (rooms ?? []).length) {
          setHousingInfoError(`Jumlah kamar tidak boleh kurang dari kamar yang sudah terdaftar (${(rooms ?? []).length}).`);
          return;
        }

        const roomNumbers = [...(rooms ?? []).map((room) => room.number), ...(residents ?? []).map((resident) => resident.room ?? '')]
          .map((value) => Number(value))
          .filter(Number.isSafeInteger);
        const floorNumbers = [...(rooms ?? []).map((room) => room.floor), ...(residents ?? []).map((resident) => resident.floor ?? '')]
          .map((value) => Number(value))
          .filter(Number.isSafeInteger);
        const highestAssignedRoom = Math.max(0, ...roomNumbers);
        const highestAssignedFloor = Math.max(0, ...floorNumbers);
        if (roomCount < highestAssignedRoom) {
          setHousingInfoError(`Jumlah kamar tidak boleh kurang dari nomor kamar yang sudah digunakan (${highestAssignedRoom}).`);
          return;
        }
        if (floorCount < highestAssignedFloor) {
          setHousingInfoError(`Jumlah lantai tidak boleh kurang dari lantai yang sudah digunakan (${highestAssignedFloor}).`);
          return;
        }
      }

      const { data, error: updateError } = await getSupabase()
        .from('properties')
        .update({
          name: cleanName,
          address: cleanAddress,
          type: editPropertyType,
          room_count: roomCount,
          floor_count: floorCount,
        })
        .eq('id', property.id)
        .eq('owner_id', ownerId)
        .select('id, name, address, type, room_count, floor_count')
        .maybeSingle();
      if (updateError) throw updateError;
      if (!data) throw new Error('Informasi kos tidak ditemukan atau tidak dapat diperbarui.');

      setProperty(data);
      setIsHousingInfoEditing(false);
    } catch (saveError) {
      setHousingInfoError(getErrorMessage(saveError, 'Informasi kos gagal disimpan. Silakan coba lagi.'));
    } finally {
      setIsSavingHousingInfo(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!email) {
      showAlert('Alamat surel belum tersedia', 'Alamat surel akun tidak dapat ditemukan untuk mengirim tautan pengaturan ulang.');
      return;
    }
    try {
      const { error: resetError } = await getSupabase().auth.resetPasswordForEmail(email);
      if (resetError) throw resetError;
      showAlert('Surel terkirim', `Tautan pengaturan ulang kata sandi dikirim ke ${email}.`);
    } catch (resetError) {
      showAlert('Gagal mengirim surel', resetError instanceof Error ? resetError.message : 'Silakan coba lagi.');
    }
  };

  const handleLogout = async () => {
    try {
      await unregisterPushNotificationsAsync();
      const { error: signOutError } = await getSupabase().auth.signOut();
      if (signOutError) throw signOutError;
      router.replace('/');
    } catch (signOutError) {
      showAlert('Gagal keluar', signOutError instanceof Error ? signOutError.message : 'Silakan coba lagi.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.replace('/owner-home')}
          accessibilityRole="button"
          accessibilityLabel="Kembali">
          <ArrowLeft size={21} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Profil</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={styles.state}>
            <ActivityIndicator size="large" color="#2563EB" />
            <Text style={styles.muted}>Memuat profil...</Text>
          </View>
        ) : error ? (
          <View style={styles.state}>
            <Text style={styles.error}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => void loadProfile()} accessibilityRole="button">
              <Text style={styles.retryText}>Coba lagi</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.profileHero}>
              <View style={styles.avatarWrap}>
                <View style={styles.avatar}>
                  {avatarUrl ? (
                    <Image source={{ uri: avatarUrl }} style={styles.avatarPhoto} />
                  ) : (
                    <Text style={styles.avatarInitials}>{initials}</Text>
                  )}
                </View>
                <TouchableOpacity
                  style={styles.cameraButton}
                  onPress={() => setIsPhotoOptionsOpen(true)}
                  disabled={isUploadingPhoto}
                  accessibilityRole="button"
                  accessibilityLabel="Ubah foto profil">
                  {isUploadingPhoto
                    ? <ActivityIndicator size="small" color="#334155" />
                    : <Camera size={19} color="#334155" />}
                </TouchableOpacity>
              </View>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.email}>{email || 'Alamat surel tidak tersedia'}</Text>
              {photoError ? <Text style={styles.photoError}>{photoError}</Text> : null}
              <TouchableOpacity
                style={styles.editProfileButton}
                onPress={openEditProfile}
                accessibilityRole="button">
                <Text style={styles.editProfileButtonText}>Ubah Profil</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.infoGroup}>
              <TouchableOpacity style={styles.referenceRow} onPress={openPersonalInformation} accessibilityRole="button">
                <View style={styles.menuIconBox}><User size={19} color="#315E83" /></View>
                <Text style={styles.referenceRowLabel}>Informasi Pribadi</Text>
                <ChevronRight size={20} color="#64748B" />
              </TouchableOpacity>
              <View style={styles.referenceDivider} />
              <TouchableOpacity style={styles.referenceRow} onPress={openHousingInformation} accessibilityRole="button">
                <View style={styles.menuIconBox}><Home size={19} color="#315E83" /></View>
                <Text style={styles.referenceRowLabel}>Informasi Kos</Text>
                <ChevronRight size={20} color="#64748B" />
              </TouchableOpacity>
              <View style={styles.referenceDivider} />
              <TouchableOpacity
                style={styles.referenceRow}
                onPress={() => router.push('/owner-rooms')}
                accessibilityRole="button">
                <View style={styles.menuIconBox}><Users size={19} color="#315E83" /></View>
                <Text style={styles.referenceRowLabel}>Kelola Penghuni Kos</Text>
                <ChevronRight size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            <View style={styles.menuContainer}>
              <TouchableOpacity
                style={styles.menuRow}
                onPress={() => setIsLanguageModalVisible(true)}
                accessibilityRole="button">
                <View style={styles.menuIconBox}><Globe2 size={19} color="#315E83" /></View>
                <View style={styles.languageSummary}>
                  <Text style={styles.menuTitle}>Bahasa &amp; Wilayah</Text>
                  <Text style={styles.menuSubtitle}>{language === 'id' ? 'Bahasa Indonesia' : 'English'}</Text>
                </View>
                <ChevronRight size={20} color="#64748B" />
              </TouchableOpacity>
              <View style={styles.menuDivider} />
              <TouchableOpacity style={styles.menuRow} onPress={() => void handlePasswordReset()} accessibilityRole="button">
                <View style={styles.menuIconBox}><KeyRound size={19} color="#315E83" /></View>
                <Text style={styles.menuTitle}>Ganti Kata Sandi</Text>
                <ChevronRight size={20} color="#64748B" />
              </TouchableOpacity>
              <View style={styles.menuDivider} />
              <TouchableOpacity
                style={styles.menuRow}
                onPress={() => setInfoModal({
                  title: 'Bantuan & Tanya Jawab',
                  content: '1. Jam malam: gerbang dikunci pukul 22.00.\n2. Pembayaran sewa paling lambat tanggal 15 setiap bulan.\n3. Kendala fasilitas dapat dilaporkan melalui menu Laporan.',
                })}
                accessibilityRole="button">
                <View style={styles.menuIconBox}><HelpCircle size={19} color="#315E83" /></View>
                <Text style={styles.menuTitle}>Bantuan &amp; Tanya Jawab</Text>
                <ChevronRight size={20} color="#64748B" />
              </TouchableOpacity>
              <View style={styles.menuDivider} />
              <TouchableOpacity style={styles.menuRow} onPress={() => void handleLogout()} accessibilityRole="button">
                <View style={styles.logoutIconBox}><LogOut size={19} color="#C73548" /></View>
                <Text style={styles.logoutTitle}>Keluar</Text>
                <ChevronRight size={20} color="#C73548" />
              </TouchableOpacity>
            </View>
            <View style={styles.bottomSpace} />
          </>
        )}
      </ScrollView>

      <Modal
        visible={isPersonalInfoVisible}
        animationType="slide"
        onRequestClose={() => {
          if (!isSaving) setIsPersonalInfoVisible(false);
        }}>
        <SafeAreaView style={styles.personalInfoSafe}>
          <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
          <View style={styles.personalInfoHeader}>
            <TouchableOpacity
              style={styles.personalInfoBackButton}
              onPress={() => setIsPersonalInfoVisible(false)}
              disabled={isSaving}
              accessibilityRole="button"
              accessibilityLabel="Kembali">
              <ArrowLeft size={21} color="#0F172A" />
            </TouchableOpacity>
            <Text style={styles.personalInfoHeaderTitle}>Informasi Pribadi</Text>
            <View style={styles.personalInfoHeaderSpacer} />
          </View>
          <ScrollView contentContainerStyle={styles.personalInfoContent} showsVerticalScrollIndicator={false}>
            <View style={styles.personalInfoHero}>
              <View style={styles.personalInfoAvatarWrap}>
                <View style={styles.personalInfoAvatar}>
                  {avatarUrl ? (
                    <Image source={{ uri: avatarUrl }} style={styles.personalInfoAvatarPhoto} />
                  ) : (
                    <Text style={styles.personalInfoAvatarInitials}>{initials}</Text>
                  )}
                </View>
                <TouchableOpacity
                  style={styles.personalInfoPhotoButton}
                  onPress={() => {
                    setPhotoError(null);
                    setIsPhotoOptionsOpen(true);
                  }}
                  disabled={isUploadingPhoto}
                  accessibilityRole="button"
                  accessibilityLabel="Ubah foto profil">
                  {isUploadingPhoto
                    ? <ActivityIndicator size="small" color="#0F172A" />
                    : <Camera size={16} color="#0F172A" />}
                </TouchableOpacity>
              </View>
              <View style={styles.personalInfoSummary}>
                <Text style={styles.personalInfoName}>{name || 'Nama belum tersedia'}</Text>
                <Text style={styles.personalInfoEmail}>{email || 'Alamat surel belum tersedia'}</Text>
              </View>
            </View>

            <View style={styles.personalInfoDetailsCard}>
              <OwnerPersonalInfoField
                label="Nama lengkap"
                value={isPersonalInfoEditing ? editName : name}
                onChangeText={isPersonalInfoEditing ? setEditName : undefined}
              />
              <OwnerPersonalInfoField label="Alamat surel" value={email} />
              <OwnerPersonalInfoField
                label="Nomor telepon"
                value={isPersonalInfoEditing ? editPhone : phone}
                onChangeText={isPersonalInfoEditing ? setEditPhone : undefined}
                keyboardType="phone-pad"
                isLast
              />
            </View>

            {editError ? <Text style={styles.personalInfoError}>{editError}</Text> : null}
            {isPersonalInfoEditing ? (
              <View style={styles.personalInfoFormActions}>
                <TouchableOpacity
                  style={styles.personalInfoCancelButton}
                  onPress={cancelPersonalInfoEditing}
                  disabled={isSaving}
                  accessibilityRole="button">
                  <Text style={styles.personalInfoCancelText}>Batal</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.personalInfoSaveButton}
                  onPress={() => void saveProfile()}
                  disabled={isSaving}
                  accessibilityRole="button">
                  {isSaving ? <ActivityIndicator color="#FFFFFF" /> : null}
                  <Text style={styles.personalInfoActionText}>{isSaving ? 'Menyimpan...' : 'Simpan'}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.personalInfoEditButton}
                onPress={() => {
                  setEditName(name);
                  setEditPhone(phone);
                  setEditError(null);
                  setIsPersonalInfoEditing(true);
                }}
                accessibilityRole="button">
                <Text style={styles.personalInfoActionText}>Ubah Profil</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={isHousingInfoVisible}
        animationType="slide"
        onRequestClose={() => setIsHousingInfoVisible(false)}>
        <SafeAreaView style={styles.personalInfoSafe}>
          <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
          <View style={styles.personalInfoHeader}>
            <TouchableOpacity
              style={styles.personalInfoBackButton}
              onPress={() => setIsHousingInfoVisible(false)}
              accessibilityRole="button"
              accessibilityLabel="Kembali">
              <ArrowLeft size={21} color="#0F172A" />
            </TouchableOpacity>
            <Text style={styles.personalInfoHeaderTitle}>Informasi Kos</Text>
            <View style={styles.personalInfoHeaderSpacer} />
          </View>
          <ScrollView contentContainerStyle={styles.personalInfoContent} showsVerticalScrollIndicator={false}>
            <View style={styles.personalInfoHero}>
              <View style={styles.housingInfoIcon}>
                <Home size={30} color="#1E40AF" />
              </View>
              <View style={styles.personalInfoSummary}>
                <Text style={styles.personalInfoName}>{property?.name || 'Informasi kos belum tersedia'}</Text>
                <Text style={styles.personalInfoEmail}>
                  {property?.address || 'Alamat kos belum tersedia'}
                </Text>
              </View>
            </View>

            {property ? (
              <>
                <View style={styles.personalInfoDetailsCard}>
                  <OwnerPersonalInfoField
                    label="Nama kos"
                    value={isHousingInfoEditing ? editPropertyName : property.name}
                    onChangeText={isHousingInfoEditing ? setEditPropertyName : undefined}
                  />
                  <OwnerPersonalInfoField
                    label="Alamat"
                    value={isHousingInfoEditing ? editPropertyAddress : property.address}
                    onChangeText={isHousingInfoEditing ? setEditPropertyAddress : undefined}
                  />
                  {isHousingInfoEditing ? (
                    <OwnerPropertyTypeField value={editPropertyType} onChange={setEditPropertyType} />
                  ) : (
                    <OwnerPersonalInfoField label="Tipe kos" value={getPropertyTypeLabel(property.type, language)} />
                  )}
                  <OwnerPersonalInfoField
                    label="Jumlah kamar"
                    value={isHousingInfoEditing ? editRoomCount : String(property.room_count)}
                    onChangeText={isHousingInfoEditing
                      ? (value) => setEditRoomCount(value.replace(/\D/g, '').slice(0, 4))
                      : undefined}
                    keyboardType="number-pad"
                  />
                  <OwnerPersonalInfoField
                    label="Jumlah lantai"
                    value={isHousingInfoEditing ? editFloorCount : String(property.floor_count)}
                    onChangeText={isHousingInfoEditing
                      ? (value) => setEditFloorCount(value.replace(/\D/g, '').slice(0, 3))
                      : undefined}
                    keyboardType="number-pad"
                    isLast
                  />
                </View>
                {housingInfoError ? <Text style={styles.personalInfoError}>{housingInfoError}</Text> : null}
                {isHousingInfoEditing ? (
                  <View style={styles.personalInfoFormActions}>
                    <TouchableOpacity
                      style={styles.personalInfoCancelButton}
                      onPress={cancelHousingInfoEditing}
                      disabled={isSavingHousingInfo}
                      accessibilityRole="button">
                      <Text style={styles.personalInfoCancelText}>Batal</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.personalInfoSaveButton}
                      onPress={() => void saveHousingInformation()}
                      disabled={isSavingHousingInfo}
                      accessibilityRole="button">
                      {isSavingHousingInfo ? <ActivityIndicator color="#FFFFFF" /> : null}
                      <Text style={styles.personalInfoActionText}>{isSavingHousingInfo ? 'Menyimpan...' : 'Simpan'}</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.personalInfoEditButton}
                    onPress={beginHousingInfoEditing}
                    accessibilityRole="button">
                    <Edit2 size={17} color="#FFFFFF" />
                    <Text style={styles.personalInfoActionText}>Ubah Informasi</Text>
                  </TouchableOpacity>
                )}
              </>
            ) : (
              <View style={styles.housingInfoEmptyCard}>
                <Text style={styles.housingInfoEmptyText}>Belum ada properti yang terhubung.</Text>
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={isEditModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsEditModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Ubah Profil</Text>
            <Text style={styles.fieldLabel}>Nama lengkap</Text>
            <TextInput
              style={styles.formInput}
              value={editName}
              onChangeText={setEditName}
              placeholder="Nama lengkap"
              maxLength={100}
              autoCapitalize="words"
            />
            <Text style={styles.fieldLabel}>Nomor telepon</Text>
            <TextInput
              style={styles.formInput}
              value={editPhone}
              onChangeText={setEditPhone}
              placeholder="Nomor telepon"
              keyboardType="phone-pad"
              maxLength={30}
            />
            {editError ? <Text style={styles.error}>{editError}</Text> : null}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setIsEditModalVisible(false)}
                disabled={isSaving}
                accessibilityRole="button">
                <Text style={styles.cancelText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveButton}
                onPress={() => void saveProfile()}
                disabled={isSaving}
                accessibilityRole="button">
                {isSaving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveButtonText}>Simpan</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={isPhotoOptionsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsPhotoOptionsOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Foto Profil</Text>
            <Text style={styles.photoDescription}>Pilih kamera untuk mengambil foto atau galeri untuk memilih foto yang sudah ada.</Text>
            <TouchableOpacity
              style={styles.photoOption}
              onPress={() => void chooseProfilePhoto('camera')}
              disabled={isUploadingPhoto}
              accessibilityRole="button">
              <Camera size={19} color="#2563EB" />
              <Text style={styles.photoOptionText}>Ambil foto dengan kamera</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.photoOption}
              onPress={() => void chooseProfilePhoto('gallery')}
              disabled={isUploadingPhoto}
              accessibilityRole="button">
              <ImagePlus size={19} color="#2563EB" />
              <Text style={styles.photoOptionText}>Pilih dari galeri</Text>
            </TouchableOpacity>
            {isUploadingPhoto ? <ActivityIndicator color="#2563EB" /> : null}
            {photoError ? <Text style={styles.error}>{photoError}</Text> : null}
            <TouchableOpacity
              style={styles.photoCancelButton}
              onPress={() => setIsPhotoOptionsOpen(false)}
              disabled={isUploadingPhoto}
              accessibilityRole="button">
              <Text style={styles.cancelText}>Batal</Text>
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
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Bahasa &amp; Wilayah</Text>
            <Text style={styles.modalDescription}>Pilih bahasa aplikasi</Text>
            {([
              ['id', 'Bahasa Indonesia'],
              ['en', 'English'],
            ] as const).map(([option, label]) => (
              <TouchableOpacity
                key={option}
                style={styles.languageOption}
                onPress={() => void selectLanguage(option)}
                accessibilityRole="button"
                accessibilityState={{ selected: language === option }}>
                <Text style={styles.optionText}>{label}</Text>
                {language === option ? <Check size={20} color="#2563EB" /> : null}
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => setIsLanguageModalVisible(false)}
              accessibilityRole="button">
              <Text style={styles.cancelText}>Tutup</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal
        visible={infoModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoModal(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{infoModal?.title}</Text>
            <Text style={styles.infoContent}>{infoModal?.content}</Text>
            <TouchableOpacity
              style={styles.saveButton}
              onPress={() => setInfoModal(null)}
              accessibilityRole="button">
              <Text style={styles.saveButtonText}>Tutup</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <View style={styles.bottomNav}>
        <TouchableOpacity style={styles.navItem} onPress={() => router.replace('/owner-home')} accessibilityRole="button" accessibilityLabel="Beranda">
          <Home size={21} color="#64748B" /><Text style={styles.navLabel}>Beranda</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => router.replace('/owner-forum')} accessibilityRole="button" accessibilityLabel="Pesan">
          <View style={{ position: 'relative' }}>
            <MessageSquare size={21} color="#64748B" />
            <BlueBadge count={unreadChatCount} />
          </View>
          <Text style={styles.navLabel}>Pesan</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} accessibilityRole="button" accessibilityLabel="Profil aktif">
          <User size={21} color="#2563EB" /><Text style={[styles.navLabel, styles.navLabelActive]}>Profil</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function OwnerPersonalInfoField({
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
  keyboardType?: 'default' | 'phone-pad' | 'number-pad';
}) {
  return (
    <View style={[styles.personalInfoDetailRow, isLast && styles.personalInfoLastDetailRow]}>
      <Text style={styles.personalInfoDetailLabel}>{label}</Text>
      {onChangeText ? (
        <TextInput
          style={styles.personalInfoDetailInput}
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          placeholder="Belum diisi"
          placeholderTextColor="#94A3B8"
          accessibilityLabel={label}
        />
      ) : (
        <Text style={styles.personalInfoDetailValue}>{value || 'Belum diisi'}</Text>
      )}
    </View>
  );
}

function OwnerPropertyTypeField({
  value,
  onChange,
}: {
  value: OwnerPropertyType;
  onChange: (value: OwnerPropertyType) => void;
}) {
  const { language } = useLanguage();

  return (
    <View style={styles.personalInfoDetailRow}>
      <Text style={styles.personalInfoDetailLabel}>Tipe kos</Text>
      <View style={styles.propertyTypeOptions}>
        {(['putra', 'putri', 'campur'] as const).map((type) => (
          <TouchableOpacity
            key={type}
            style={[styles.propertyTypeOption, value === type && styles.propertyTypeOptionSelected]}
            onPress={() => onChange(type)}
            accessibilityRole="button"
            accessibilityState={{ selected: value === type }}>
            <Text style={[styles.propertyTypeOptionText, value === type && styles.propertyTypeOptionTextSelected]}>
              {getPropertyTypeLabel(type, language)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

function getPropertyTypeLabel(type: OwnerPropertyType, language: AppLanguage) {
  const labels: Record<OwnerPropertyType, { id: string; en: string }> = {
    putra: { id: 'Putra', en: 'Men' },
    putri: { id: 'Putri', en: 'Women' },
    campur: { id: 'Campur', en: 'Mixed' },
  };
  return labels[type][language];
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return fallback;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  header: { minHeight: 68, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, backgroundColor: '#FFFFFF' },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, borderWidth: 1, borderColor: '#E2E8F0' },
  headerSpacer: { width: 42 },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '800', color: '#0F172A' },
  content: { paddingHorizontal: 24, paddingTop: 24, gap: 24, paddingBottom: 20 },
  state: { minHeight: 260, alignItems: 'center', justifyContent: 'center', gap: 12 },
  muted: { color: '#64748B', fontSize: 13 },
  error: { color: '#B91C1C', fontSize: 13, lineHeight: 20 },
  retryButton: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: '#2563EB' },
  retryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  profileHero: { alignItems: 'center', gap: 8, paddingTop: 2, paddingBottom: 2 },
  avatarWrap: { position: 'relative', marginBottom: 8 },
  avatar: { width: 132, height: 132, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 66, backgroundColor: '#E8F1FA' },
  avatarPhoto: { width: '100%', height: '100%' },
  avatarInitials: { color: '#315E83', fontSize: 36, fontWeight: '900' },
  cameraButton: { position: 'absolute', right: 0, bottom: 1, width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 20, backgroundColor: '#FFFFFF' },
  name: { color: '#0F172A', fontSize: 22, fontWeight: '800', textAlign: 'center' },
  email: { color: '#475569', fontSize: 15, textAlign: 'center' },
  photoError: { color: '#B91C1C', fontSize: 12, textAlign: 'center' },
  editProfileButton: { width: 210, minHeight: 50, alignItems: 'center', justifyContent: 'center', marginTop: 10, borderRadius: 12, backgroundColor: '#16A34A' },
  editProfileButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  infoGroup: { paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 23, backgroundColor: '#FFFFFF' },
  referenceRow: { minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 10 },
  referenceRowLabel: { flex: 1, color: '#0F172A', fontSize: 16, fontWeight: '600' },
  referenceDivider: { height: 1, marginLeft: 72, backgroundColor: '#E2E8F0' },
  menuContainer: { paddingVertical: 2, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 23, backgroundColor: '#FFFFFF' },
  menuRow: { minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 18, paddingVertical: 12 },
  menuIconBox: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#E8F1FA' },
  logoutIconBox: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#FDE4E7' },
  languageSummary: { flex: 1 },
  menuTitle: { flex: 1, color: '#0F172A', fontSize: 14, fontWeight: '700' },
  menuSubtitle: { marginTop: 3, color: '#64748B', fontSize: 12 },
  logoutTitle: { flex: 1, color: '#DC2626', fontSize: 14, fontWeight: '700' },
  menuDivider: { height: 1, marginLeft: 80, backgroundColor: '#E2E8F0' },
  bottomSpace: { height: 32 },
  modalOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(15, 23, 42, 0.55)' },
  modalCard: { width: '100%', gap: 12, padding: 20, borderRadius: 18, backgroundColor: '#FFFFFF' },
  modalTitle: { color: '#0F172A', fontSize: 18, fontWeight: '800' },
  modalDescription: { color: '#64748B', fontSize: 13 },
  fieldLabel: { color: '#334155', fontSize: 13, fontWeight: '700' },
  formInput: { minHeight: 46, paddingHorizontal: 12, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, color: '#0F172A', fontSize: 14 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelButton: { minHeight: 44, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#F1F5F9' },
  cancelText: { color: '#334155', fontSize: 13, fontWeight: '800' },
  saveButton: { minHeight: 44, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#16A34A' },
  saveButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  photoDescription: { color: '#475569', fontSize: 14, lineHeight: 21 },
  photoOption: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#EFF6FF' },
  photoOptionText: { color: '#0F172A', fontSize: 14, fontWeight: '700' },
  photoCancelButton: { minHeight: 42, alignItems: 'flex-start', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#F1F5F9' },
  optionText: { flex: 1, color: '#0F172A', fontSize: 14, fontWeight: '600' },
  languageOption: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#F8FAFC' },
  infoContent: { color: '#475569', fontSize: 14, lineHeight: 22 },
  personalInfoSafe: { flex: 1, backgroundColor: '#F8FAFC' },
  personalInfoHeader: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
  },
  personalInfoBackButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: '#F1F5F9',
  },
  personalInfoHeaderTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '800', color: '#0F172A' },
  personalInfoHeaderSpacer: { width: 42 },
  personalInfoContent: { padding: 22, gap: 20, paddingBottom: 32 },
  personalInfoHero: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8 },
  personalInfoAvatarWrap: { position: 'relative' },
  personalInfoAvatar: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 36,
    backgroundColor: '#DBEAFE',
    overflow: 'hidden',
  },
  personalInfoAvatarPhoto: { width: '100%', height: '100%' },
  personalInfoAvatarInitials: { color: '#1E40AF', fontSize: 22, fontWeight: '900' },
  personalInfoPhotoButton: {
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
  personalInfoSummary: { flex: 1, gap: 5 },
  housingInfoIcon: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 36,
    backgroundColor: '#DBEAFE',
  },
  housingInfoEmptyCard: {
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
  },
  housingInfoEmptyText: { color: '#64748B', fontSize: 14, lineHeight: 21 },
  personalInfoName: { color: '#0F172A', fontSize: 18, fontWeight: '800' },
  personalInfoEmail: { color: '#64748B', fontSize: 13 },
  personalInfoDetailsCard: {
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 18,
  },
  personalInfoDetailRow: { paddingVertical: 10, gap: 5, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  personalInfoLastDetailRow: { borderBottomWidth: 0 },
  personalInfoDetailLabel: { color: '#64748B', fontSize: 12, fontWeight: '600' },
  personalInfoDetailValue: { color: '#0F172A', fontSize: 14, lineHeight: 20, fontWeight: '700' },
  personalInfoDetailInput: {
    minHeight: 38,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 9,
    color: '#0F172A',
    fontSize: 14,
    backgroundColor: '#FFFFFF',
  },
  propertyTypeOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
  propertyTypeOption: {
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
  },
  propertyTypeOptionSelected: { borderColor: '#16A34A', backgroundColor: '#F0FDF4' },
  propertyTypeOptionText: { color: '#475569', fontSize: 12, fontWeight: '700' },
  propertyTypeOptionTextSelected: { color: '#15803D' },
  personalInfoError: { color: '#B91C1C', fontSize: 13, lineHeight: 20 },
  personalInfoEditButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    backgroundColor: '#16A34A',
  },
  personalInfoFormActions: { flexDirection: 'row', gap: 10 },
  personalInfoCancelButton: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  personalInfoCancelText: { color: '#475569', fontSize: 14, fontWeight: '800' },
  personalInfoSaveButton: {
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
  personalInfoActionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  bottomNav: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 10, paddingBottom: 16, borderTopWidth: 1, borderTopColor: '#E2E8F0', backgroundColor: '#FFFFFF' },
  navItem: { minWidth: 64, alignItems: 'center', justifyContent: 'center', gap: 3 },
  navLabel: { color: '#64748B', fontSize: 11, fontWeight: '600' },
  navLabelActive: { color: '#2563EB', fontWeight: '800' },
});
