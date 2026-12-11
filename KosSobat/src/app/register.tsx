import React, { useState } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  StatusBar,
  Platform,
  KeyboardAvoidingView,
  Image,
  useWindowDimensions,
} from 'react-native';
import { Text, TextInput, TouchableOpacity } from '../components/typography';
import type { TextInputProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { registerApi, type AddressPartsPayload } from '../services/supabaseAuth';
import {
  formatAddressParts,
  normalizeAddressSegment,
  sanitizeAddressParts,
  sanitizeDigitsOnly,
  validateOriginAddress,
} from '../services/address';
import {
  ArrowLeft,
  Briefcase,
  ShieldCheck,
  User,
  Building2,
  Mail,
  Smartphone,
  Lock,
  Eye,
  EyeOff,
  Check,
  MapPin,
} from 'lucide-react-native';

export {
  formatAddressParts,
  normalizeAddressSegment,
  sanitizeAddressParts,
  sanitizeDigitsOnly,
  validateOriginAddress,
};

const APP_LOGO = require('../Prototype/logo.png');

function FormTextInput({ style, ...props }: TextInputProps) {
  return (
    <TextInput
      {...props}
      underlineColorAndroid="transparent"
      selectionColor="#2563EB"
      style={[
        { outlineWidth: 0, outlineColor: 'transparent' },
        style,
      ]}
    />
  );
}

export default function RegisterScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  // ==========================================
  // STATE REGISTER PENGHUNI
  // ==========================================
  const [namaPenghuni, setNamaPenghuni] = useState('');
  const [waPenghuni, setWaPenghuni] = useState('');
  const [emailPenghuni, setEmailPenghuni] = useState('');
  const [pekerjaanPenghuni, setPekerjaanPenghuni] = useState('');
  const [instansiJurusan, setInstansiJurusan] = useState('');
  const [namaKosPenghuni, setNamaKosPenghuni] = useState('');
  const [jalanAsal, setJalanAsal] = useState('');
  const [rtAsal, setRtAsal] = useState('');
  const [rwAsal, setRwAsal] = useState('');
  const [desaAsal, setDesaAsal] = useState('');
  const [kecamatanAsal, setKecamatanAsal] = useState('');
  const [kabupatenAsal, setKabupatenAsal] = useState('');
  const [provinsiAsal, setProvinsiAsal] = useState('');
  const [kodePosAsal, setKodePosAsal] = useState('');
  const [nomorKamarPenghuni, setNomorKamarPenghuni] = useState('');
  const [lantaiKamarPenghuni, setLantaiKamarPenghuni] = useState('');

  const [sandiPenghuni, setSandiPenghuni] = useState('');
  const [konfirmasiSandiPenghuni, setKonfirmasiSandiPenghuni] = useState('');
  const [showSandiPenghuni, setShowSandiPenghuni] = useState(false);
  const [showKonfirmasiPenghuni, setShowKonfirmasiPenghuni] = useState(false);
  const [agreePenghuni, setAgreePenghuni] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Submit Handler Penghuni
  const handleRegisterPenghuni = async () => {
    setFormError(null);
    if (!namaPenghuni.trim() || !waPenghuni.trim() || !emailPenghuni.trim() || !pekerjaanPenghuni.trim() || !nomorKamarPenghuni.trim() || !lantaiKamarPenghuni.trim() || !sandiPenghuni || !konfirmasiSandiPenghuni) {
      setFormError('Semua data wajib diisi, termasuk identitas, kamar, dan lantai.');
      return;
    }

    const rawOriginAddress: AddressPartsPayload = {
      street: jalanAsal,
      rt: rtAsal,
      rw: rwAsal,
      village: desaAsal,
      district: kecamatanAsal,
      city: kabupatenAsal,
      province: provinsiAsal,
      postalCode: kodePosAsal,
    };
    const addressError = validateOriginAddress(rawOriginAddress);
    if (addressError) {
      setFormError(addressError);
      return;
    }

    if (!Number.isInteger(Number(nomorKamarPenghuni)) || Number(nomorKamarPenghuni) < 1) {
      setFormError('Nomor kamar harus berupa angka minimal 1.');
      return;
    }
    if (!Number.isInteger(Number(lantaiKamarPenghuni)) || Number(lantaiKamarPenghuni) < 1) {
      setFormError('Nomor lantai harus berupa angka minimal 1.');
      return;
    }
    if (sandiPenghuni !== konfirmasiSandiPenghuni) {
      setFormError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    if (sandiPenghuni.length < 8) {
      setFormError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (!agreePenghuni) {
      setFormError('Centang persetujuan syarat dan tata tertib sebelum mendaftar.');
      return;
    }

    const formattedOriginAddress = formatAddressParts(
      sanitizeAddressParts(rawOriginAddress),
    );

    setIsSubmitting(true);
    try {
      const result = await registerApi({
        email: emailPenghuni,
        password: sandiPenghuni,
        phone: waPenghuni,
        name: namaPenghuni,
        originAddress: formattedOriginAddress,
        role: 'penghuni',
        activityStatus: pekerjaanPenghuni.trim(),
        institution: instansiJurusan.trim() || undefined,
        boardingHouseName: namaKosPenghuni.trim() || undefined,
        room: nomorKamarPenghuni,
        floor: lantaiKamarPenghuni,
      });
      if (result.hasSession) {
        router.replace('/home');
      } else {
        router.replace({ pathname: '/', params: { role: 'penghuni', registered: '1' } });
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Pendaftaran gagal. Periksa koneksi dan konfigurasi Supabase.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#1D4ED8" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          <View
            style={[
              styles.heroBanner,
              {
                height: Math.max(windowHeight * 0.34, 280),
                paddingTop: Math.max(insets.top, 12),
              },
            ]}>
            <TouchableOpacity
              style={styles.circleBtn}
              accessibilityLabel="Kembali"
              activeOpacity={0.75}
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/');
                }
              }}>
              <ArrowLeft size={22} color="#0F172A" />
            </TouchableOpacity>

            <View style={styles.heroRow}>
              <View style={styles.heroTextColumn}>
                <Text style={styles.heroTitle}>
                  {'Daftar,\nAkun Penghuni!'}
                </Text>
                <Text style={styles.heroSubtitle}>
                  Bergabung dengan hunian kos
                </Text>
              </View>
              <View style={styles.mainBrandLogo}>
                <View style={styles.logoCircle}>
                  <Image
                    accessibilityLabel="Logo KosSobat"
                    source={APP_LOGO}
                    style={styles.brandLogoImage}
                    resizeMode="cover"
                  />
                </View>
              </View>
            </View>
          </View>

          <View
            style={[
              styles.formPanel,
              { paddingBottom: Math.max(insets.bottom, 20) + 16 },
            ]}>
            <View style={styles.formContent}>
              <View style={styles.cardSection}>
                <View style={styles.sectionHeaderRow}>
                  <User size={18} color="#2563EB" />
                  <Text style={styles.sectionTitle}>Identitas Diri</Text>
                </View>

                {/* Nama Lengkap */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Nama Lengkap <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <User size={18} color="#94A3B8" style={styles.inputIcon} />
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Nama Lengkap"
                      placeholderTextColor="#94A3B8"
                      value={namaPenghuni}
                      onChangeText={setNamaPenghuni}
                    />
                  </View>
                </View>

                {/* WhatsApp */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Nomor Telepon Aktif <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <Smartphone size={18} color="#94A3B8" style={styles.inputIcon} />
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="0812-XXXX-XXXX"
                      placeholderTextColor="#94A3B8"
                      value={waPenghuni}
                      onChangeText={setWaPenghuni}
                      keyboardType="phone-pad"
                    />
                  </View>
                </View>

                {/* Email */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Alamat surel aktif <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <Mail size={18} color="#94A3B8" style={styles.inputIcon} />
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="nama@email.com"
                      placeholderTextColor="#94A3B8"
                      value={emailPenghuni}
                      onChangeText={setEmailPenghuni}
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />
                  </View>
                </View>

                {/* Pekerjaan */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Pekerjaan <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <Briefcase size={18} color="#94A3B8" style={styles.inputIcon} />
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Tulis pekerjaan Anda"
                      placeholderTextColor="#94A3B8"
                      value={pekerjaanPenghuni}
                      onChangeText={setPekerjaanPenghuni}
                    />
                  </View>
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Instansi / Keterangan{' '}
                    <Text style={styles.optionalText}>(Opsional)</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <Building2 size={18} color="#94A3B8" style={styles.inputIcon} />
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Nama kampus & jurusan, perusahaan, dll."
                      placeholderTextColor="#94A3B8"
                      value={instansiJurusan}
                      onChangeText={setInstansiJurusan}
                    />
                  </View>
                </View>
              </View>

              {/* Informasi Hunian */}
              <View style={styles.cardSection}>
                <View style={styles.sectionHeaderRow}>
                  <Building2 size={18} color="#2563EB" />
                  <Text style={styles.sectionTitle}>Informasi Hunian</Text>
                </View>
                <Text style={styles.infoHintText}>
                  Data hunian Anda akan langsung terhubung ke akun pengelola kos utama.
                </Text>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Nama Kos <Text style={styles.optionalText}>(Opsional)</Text></Text>
                  <View style={styles.inputWrap}>
                    <Building2 size={18} color="#94A3B8" style={styles.inputIcon} />
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Kosongkan untuk otomatis ke kos utama"
                      placeholderTextColor="#94A3B8"
                      value={namaKosPenghuni}
                      onChangeText={setNamaKosPenghuni}
                    />
                  </View>
                  <Text style={styles.helperText}>Jika dikosongkan, akun otomatis terhubung ke properti pemilik kos.</Text>
                </View>
                <View style={styles.roomInputRow}>
                  <View style={[styles.inputGroup, styles.roomInputField]}>
                    <Text style={styles.inputLabel}>Nomor Kamar <Text style={styles.requiredStar}>*</Text></Text>
                    <View style={styles.inputWrap}>
                      <FormTextInput
                        style={[styles.textInput, { paddingLeft: 12 }]}
                        placeholder="Contoh: 4"
                        placeholderTextColor="#94A3B8"
                        value={nomorKamarPenghuni}
                        onChangeText={setNomorKamarPenghuni}
                      />
                    </View>
                  </View>
                  <View style={[styles.inputGroup, styles.roomFloorInput]}>
                    <Text style={styles.inputLabel}>Lantai <Text style={styles.requiredStar}>*</Text></Text>
                    <View style={styles.inputWrap}>
                      <FormTextInput
                        style={[styles.textInput, { paddingLeft: 12 }]}
                        placeholder="Contoh: 2"
                        placeholderTextColor="#94A3B8"
                        value={lantaiKamarPenghuni}
                        onChangeText={setLantaiKamarPenghuni}
                        keyboardType="number-pad"
                      />
                    </View>
                  </View>
                </View>

                <View style={styles.sectionDivider} />

                {/* Sub-bagian Alamat Asal */}
                <View style={styles.subSectionHeaderRow}>
                  <MapPin size={16} color="#2563EB" />
                  <Text style={styles.subSectionTitle}>Alamat Asal</Text>
                </View>

                {/* 1. Jalan / Detail Jalan & No. Rumah */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Jalan / No. Rumah <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <MapPin size={18} color="#94A3B8" style={styles.inputIcon} />
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Contoh: Jl. Pasangrahan No. 12"
                      placeholderTextColor="#94A3B8"
                      value={jalanAsal}
                      onChangeText={setJalanAsal}
                    />
                  </View>
                </View>

                {/* 2. RT dan RW */}
                <View style={styles.rtRwRow}>
                  <View style={[styles.inputGroup, styles.rtRwField]}>
                    <Text style={styles.inputLabel}>
                      RT <Text style={styles.requiredStar}>*</Text>
                    </Text>
                    <View style={styles.inputWrap}>
                      <FormTextInput
                        style={styles.textInput}
                        placeholder="Contoh: 002"
                        placeholderTextColor="#94A3B8"
                        value={rtAsal}
                        onChangeText={(text) => setRtAsal(sanitizeDigitsOnly(text, 3))}
                        keyboardType="number-pad"
                        maxLength={3}
                      />
                    </View>
                  </View>
                  <View style={[styles.inputGroup, styles.rtRwField]}>
                    <Text style={styles.inputLabel}>
                      RW <Text style={styles.requiredStar}>*</Text>
                    </Text>
                    <View style={styles.inputWrap}>
                      <FormTextInput
                        style={styles.textInput}
                        placeholder="Contoh: 003"
                        placeholderTextColor="#94A3B8"
                        value={rwAsal}
                        onChangeText={(text) => setRwAsal(sanitizeDigitsOnly(text, 3))}
                        keyboardType="number-pad"
                        maxLength={3}
                      />
                    </View>
                  </View>
                </View>

                {/* 3. Desa / Kelurahan */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Desa / Kelurahan <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Contoh: Desa / Kelurahan"
                      placeholderTextColor="#94A3B8"
                      value={desaAsal}
                      onChangeText={setDesaAsal}
                    />
                  </View>
                </View>

                {/* 4. Kecamatan */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Kecamatan <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Contoh: Kecamatan"
                      placeholderTextColor="#94A3B8"
                      value={kecamatanAsal}
                      onChangeText={setKecamatanAsal}
                    />
                  </View>
                </View>

                {/* 5. Kabupaten / Kota */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Kabupaten / Kota <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Contoh: Kabupaten / Kota"
                      placeholderTextColor="#94A3B8"
                      value={kabupatenAsal}
                      onChangeText={setKabupatenAsal}
                    />
                  </View>
                </View>

                {/* 6. Provinsi */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Provinsi <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Provinsi, misal: Jawa Timur"
                      placeholderTextColor="#94A3B8"
                      value={provinsiAsal}
                      onChangeText={setProvinsiAsal}
                    />
                  </View>
                </View>

                {/* 7. Kode Pos (Opsional, numerik) */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Kode Pos <Text style={styles.optionalText}>(Opsional)</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Contoh: 65141"
                      placeholderTextColor="#94A3B8"
                      value={kodePosAsal}
                      onChangeText={(text) => setKodePosAsal(sanitizeDigitsOnly(text, 5))}
                      keyboardType="number-pad"
                      maxLength={5}
                    />
                  </View>
                </View>
              </View>

              {/* Card 3: Keamanan Akun */}
              <View style={styles.cardSection}>
                <View style={styles.sectionHeaderRow}>
                  <ShieldCheck size={19} color="#2563EB" />
                  <Text style={styles.sectionTitle}>Keamanan Akun</Text>
                </View>

                {/* Kata Sandi Baru */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Kata Sandi Baru <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <Lock size={18} color="#94A3B8" style={styles.inputIcon} />
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Minimal 8 karakter"
                      placeholderTextColor="#94A3B8"
                      value={sandiPenghuni}
                      onChangeText={setSandiPenghuni}
                      secureTextEntry={!showSandiPenghuni}
                    />
                    <TouchableOpacity
                      onPress={() => setShowSandiPenghuni(!showSandiPenghuni)}
                      style={styles.eyeIconBtn}>
                      {showSandiPenghuni ? (
                        <Eye size={18} color="#94A3B8" />
                      ) : (
                        <EyeOff size={18} color="#94A3B8" />
                      )}
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Konfirmasi Kata Sandi */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Konfirmasi Kata Sandi <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <View style={styles.inputWrap}>
                    <Lock size={18} color="#94A3B8" style={styles.inputIcon} />
                    <FormTextInput
                      style={styles.textInput}
                      placeholder="Ulangi kata sandi baru"
                      placeholderTextColor="#94A3B8"
                      value={konfirmasiSandiPenghuni}
                      onChangeText={setKonfirmasiSandiPenghuni}
                      secureTextEntry={!showKonfirmasiPenghuni}
                    />
                    <TouchableOpacity
                      onPress={() => setShowKonfirmasiPenghuni(!showKonfirmasiPenghuni)}
                      style={styles.eyeIconBtn}>
                      {showKonfirmasiPenghuni ? (
                        <Eye size={18} color="#94A3B8" />
                      ) : (
                        <EyeOff size={18} color="#94A3B8" />
                      )}
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Checkbox Syarat & Tata Tertib */}
                <TouchableOpacity
                  style={styles.termsRow}
                  activeOpacity={0.8}
                  onPress={() => setAgreePenghuni(!agreePenghuni)}>
                  <View
                    style={[
                      styles.checkboxBox,
                      agreePenghuni && styles.checkboxBoxActive,
                    ]}>
                    {agreePenghuni && (
                      <Check size={12} color="#FFFFFF" strokeWidth={3} />
                    )}
                  </View>
                  <Text style={styles.termsText}>
                    Saya menyetujui <Text style={styles.termsLink}>Syarat & Ketentuan</Text>{' '}
                    serta{' '}
                    <Text style={styles.termsLink}>Tata Tertib Kos</Text>{' '}
                    yang berlaku untuk kenyamanan bersama.
                  </Text>
                </TouchableOpacity>
              </View>

              {formError && <Text accessibilityRole="alert" style={styles.formError}>{formError}</Text>}
              {/* Tombol Aksi Penghuni */}
              <TouchableOpacity
                style={[styles.primaryBtn, isSubmitting && { opacity: 0.6 }]}
                onPress={handleRegisterPenghuni}
                disabled={isSubmitting}
                activeOpacity={0.85}>
                <Text style={styles.primaryBtnText}>
                  {isSubmitting ? 'Mendaftarkan akun...' : 'Daftar ➔'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Footer: Kembali ke Login */}
            <View style={styles.footerWrap}>
              <Text style={styles.footerNote}>Sudah punya akun? </Text>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => router.push('/')}>
                <Text style={styles.footerLink}>Masuk</Text>
              </TouchableOpacity>
            </View>

            <View style={{ height: 16 }} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#1D4ED8',
  },
  scrollContent: {
    flexGrow: 1,
    backgroundColor: '#1D4ED8',
  },
  heroBanner: {
    width: '100%',
    backgroundColor: '#1D4ED8',
    paddingHorizontal: 24,
    paddingBottom: 52,
    overflow: 'hidden',
  },
  circleBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 1,
    shadowColor: '#0F172A',
    shadowOpacity: 0.12,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 22,
  },
  heroTextColumn: {
    flex: 1,
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 34,
  },
  heroSubtitle: {
    color: '#FFFFFF',
    fontSize: 15,
    lineHeight: 21,
    marginTop: 18,
    maxWidth: 250,
  },
  mainBrandLogo: {
    width: '30%',
    maxWidth: 160,
    height: 136,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogoImage: {
    width: 64,
    height: 64,
  },
  formPanel: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 38,
    borderTopRightRadius: 38,
    marginTop: -18,
    paddingHorizontal: 22,
    paddingTop: 30,
  },
  formContent: {
    gap: 16,
  },

  // 4. Role Switcher Tab
  roleSwitcherContainer: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 16,
    padding: 4,
    marginBottom: 16,
  },
  roleTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    gap: 6,
  },
  roleTabActive: {
    backgroundColor: '#2563EB',
    shadowColor: '#2563EB',
    shadowOpacity: 0.3,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 3,
  },
  roleTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  roleTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // Cards
  cardSection: {
    backgroundColor: 'transparent',
    borderRadius: 0,
    padding: 0,
    borderWidth: 0,
    gap: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  verifiedBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  verifiedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2563EB',
  },

  // Inputs
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  requiredStar: {
    color: '#EF4444',
  },
  optionalText: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '500',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8DEE8',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 54,
  },
  inputIcon: {
    marginRight: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    paddingVertical: 8,
  },
  eyeIconBtn: {
    padding: 4,
  },
  infoHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  infoHintText: {
    fontSize: 11,
    color: '#64748B',
    flex: 1,
  },
  helperText: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16,
    marginTop: 2,
  },

  // Status buttons Penghuni
  statusButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statusBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    gap: 6,
  },
  statusBtnActive: {
    backgroundColor: '#2563EB',
    shadowColor: '#2563EB',
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 3,
  },
  statusBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  statusBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // Unit kos
  labelBetweenRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  scanQrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  scanQrText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  kodeInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 48,
  },
  kodeTextInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#1E40AF',
    marginLeft: 8,
  },
  foundBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 4,
  },
  foundBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#16A34A',
  },

  // Property info card
  propertyInfoCard: {
    flexDirection: 'row',
    backgroundColor: '#EEF4FF',
    borderRadius: 14,
    padding: 12,
    gap: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  propertyIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  propertyTextBox: {
    flex: 1,
  },
  propertyTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 2,
  },
  propertyAddress: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 4,
  },
  pengelolaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  blueDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2563EB',
  },
  pengelolaText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2563EB',
  },

  // Capacity inputs
  kamarSubLabel: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
  },
  roomInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  roomInputField: {
    flex: 1,
  },
  roomFloorInput: {
    width: 112,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 4,
  },
  subSectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  subSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  rtRwRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rtRwField: {
    flex: 1,
  },
  // Tipe Kos Pemilik
  tipeKosRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tipeKosBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    gap: 6,
  },
  tipeKosBtnActive: {
    backgroundColor: '#2563EB',
    shadowColor: '#2563EB',
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 3,
  },
  tipeKosText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  tipeKosTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  notifOtomatisPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    gap: 4,
  },
  notifOtomatisText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2563EB',
  },
  // Highlight Features Pemilik
  highlightSection: {
    backgroundColor: '#EEF4FF',
    borderRadius: 18,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  highlightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  highlightTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E40AF',
  },
  featureRowCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  featureIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  featureDesc: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16,
  },

  // Terms Checkbox
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 4,
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    marginTop: 2,
  },
  checkboxBoxActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  termsText: {
    flex: 1,
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
  },
  termsLink: {
    color: '#2563EB',
    fontWeight: '700',
  },

  // Primary Button
  primaryBtn: {
    backgroundColor: '#2563EB',
    height: 58,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    shadowColor: '#2563EB',
    shadowOpacity: 0.35,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 4,
  },
  primaryBtnText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  formError: {
    color: '#B91C1C',
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 13,
    lineHeight: 19,
  },

  // Footer
  footerWrap: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 14,
  },
  footerNote: {
    fontSize: 13,
    color: '#64748B',
  },
  footerLink: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2563EB',
  },
});
