import { router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { ArrowLeft, Camera, CheckCircle2, ClipboardList, Clock3, ImagePlus, RefreshCw, Search, Send, Trash2, Wrench, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Modal, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { Text, TextInput, TouchableOpacity } from './typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';
import { notifyAppEvent } from '../services/notification';
import { isAllowedOwnerEmail } from '../services/supabaseAuth';
import { formatLocalizedDate, useLanguage, useLocalizedAlert } from '../services/localization';

type Role = 'penghuni' | 'pemilik';
type ReportStatus = 'baru' | 'diproses' | 'selesai';
export type ReportFilter = 'Semua' | 'Baru' | 'Sedang Diproses' | 'Selesai';
export type Report = {
  id: string;
  resident_id: string;
  property_id: string;
  title: string;
  description: string;
  status: ReportStatus;
  created_at: string;
  attachment_path: string | null;
  attachmentUrl?: string | null;
};

type SupabaseErrorLike = { code?: string; message?: string; status?: number };
type ReportPhoto = {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
};

const REPORT_PHOTOS_BUCKET = 'maintenance-report-photos';
const MAX_REPORT_PHOTO_SIZE = 10 * 1024 * 1024;
const REPORT_FILTERS: ReportFilter[] = [
  'Semua',
  'Baru',
  'Sedang Diproses',
  'Selesai',
];

const statusText = (status: ReportStatus) => status === 'baru' ? 'Baru' : status === 'diproses' ? 'Sedang Diproses' : 'Selesai';

export function filterReports(
  reports: Report[],
  activeFilter: ReportFilter,
  searchQuery: string,
  residentNames: Record<string, string>,
) {
  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  return reports.filter((report) => {
    const matchesFilter = activeFilter === 'Semua'
      || (activeFilter === 'Baru' && report.status === 'baru')
      || (activeFilter === 'Sedang Diproses' && report.status === 'diproses')
      || (activeFilter === 'Selesai' && report.status === 'selesai');
    const searchableText = [
      report.title,
      report.description,
      residentNames[report.resident_id] ?? '',
      statusText(report.status),
    ].join(' ').toLocaleLowerCase();
    return matchesFilter && (!normalizedSearch || searchableText.includes(normalizedSearch));
  });
}

function reportErrorMessage(error: unknown) {
  const details = (error ?? {}) as SupabaseErrorLike;
  const message = details.message ?? (error instanceof Error ? error.message : '');
  if (/attachment_path|maintenance-report-photos|bucket not found|storage\.objects/i.test(message)) {
    return 'Fitur foto laporan belum tersedia di Supabase. Jalankan file supabase/migrations/20261202_report_attachments.sql melalui SQL Editor, lalu muat ulang.';
  }
  if (details.code === 'PGRST205' || details.status === 404 || /maintenance_reports.*(schema cache|not found)|could not find.*maintenance_reports/i.test(message)) {
    return 'Tabel laporan belum tersedia di Supabase. Jalankan file supabase/migrations/20261130_owner_resident_features.sql melalui SQL Editor Supabase, lalu muat ulang.';
  }
  return message || 'Laporan gagal dimuat.';
}

export function ReportsWorkspace({ role, selectedReportId }: { role: Role; selectedReportId?: string }) {
  const { language } = useLanguage();
  const showAlert = useLocalizedAlert();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [residentNames, setResidentNames] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<ReportFilter>('Semua');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<ReportPhoto | null>(null);
  const [cameraVisible, setCameraVisible] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error('Silakan masuk kembali untuk melihat laporan.');
      let propertyId: string | null = null;
      if (role === 'pemilik') {
        if (!isAllowedOwnerEmail(auth.user.email)) {
          await supabase.auth.signOut();
          throw new Error('Akses ditolak. Hanya 1 akun pemilik utama yang diizinkan.');
        }
        const { data: property, error: propertyError } = await supabase
          .from('properties')
          .select('id')
          .eq('owner_id', auth.user.id)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (propertyError) throw propertyError;
        if (!property) throw new Error('Akun pemilik belum terhubung dengan data properti kos.');
        propertyId = property.id;
      } else {
        const { data: resident, error: residentError } = await supabase
          .from('users')
          .select('property_id')
          .eq('id', auth.user.id)
          .single();
        if (residentError) throw residentError;
        if (!resident?.property_id) throw new Error('Akun belum terhubung dengan properti kos.');
        propertyId = resident.property_id;
      }

      let query = supabase.from('maintenance_reports')
        .select('id, resident_id, property_id, title, description, status, created_at, attachment_path')
        .eq('property_id', propertyId!)
        .order('created_at', { ascending: false });
      if (selectedReportId) {
        query = query.eq('id', selectedReportId);
      } else if (role === 'penghuni') {
        query = query.eq('resident_id', auth.user.id);
      }
      const { data, error: queryError } = await query;
      if (queryError) throw queryError;
      const rows = (data ?? []) as Report[];
      const reportsWithImageUrls = await Promise.all(rows.map(async (report) => {
        if (!report.attachment_path) return { ...report, attachmentUrl: null };
        const { data: signedImage, error: signedImageError } = await supabase.storage
          .from(REPORT_PHOTOS_BUCKET)
          .createSignedUrl(report.attachment_path, 60 * 60);
        if (signedImageError) throw signedImageError;
        return { ...report, attachmentUrl: signedImage.signedUrl };
      }));
      setReports(reportsWithImageUrls);
      if (role === 'pemilik' && rows.length) {
        const ids = [...new Set(rows.map((item) => item.resident_id))];
        const { data: residents, error: residentsError } = await supabase.from('resident_details').select('id, full_name').in('id', ids);
        if (residentsError) throw residentsError;
        setResidentNames(Object.fromEntries((residents ?? []).map((item) => [item.id, item.full_name])));
      } else {
        setResidentNames({});
      }
    } catch (loadError) {
      if (!silent) {
        setReports([]);
        setError(reportErrorMessage(loadError));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [role, selectedReportId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const supabase = getSupabase();
    const channelId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const channel = typeof supabase.channel === 'function'
      ? supabase
        .channel(`realtime-reports-${channelId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance_reports' }, () => {
          void load(true);
        })
        .subscribe()
      : null;

    const pollTimer = setInterval(() => {
      if (AppState.currentState === 'active') {
        void load(true);
      }
    }, 5000);

    return () => {
      if (channel && typeof supabase.removeChannel === 'function') {
        void supabase.removeChannel(channel);
      }
      clearInterval(pollTimer);
    };
  }, [load]);

  const pickPhoto = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) setPhoto(result.assets[0]);
    } catch (pickerError) {
      showAlert('Foto tidak dapat dipilih', pickerError instanceof Error ? pickerError.message : 'Silakan coba lagi.');
    }
  };

  const takePhoto = async () => {
    try {
      if (!cameraPermission?.granted) {
        const permission = await requestCameraPermission();
        if (!permission.granted) {
          showAlert(
            'Izin kamera diperlukan',
            permission.canAskAgain
              ? 'Izinkan KosSobat menggunakan kamera untuk memotret kerusakan.'
              : 'Aktifkan izin kamera KosSobat melalui pengaturan perangkat atau browser.',
          );
          return;
        }
      }
      setCameraReady(false);
      setCameraVisible(true);
    } catch (cameraError) {
      showAlert('Kamera tidak dapat dibuka', cameraError instanceof Error ? cameraError.message : 'Silakan coba lagi.');
    }
  };

  const capturePhoto = async () => {
    if (!cameraRef.current || !cameraReady) return;
    try {
      const captured = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (!captured?.uri) throw new Error('Foto tidak berhasil diambil.');
      setPhoto({
        uri: captured.uri,
        fileName: `foto-kerusakan-${Date.now()}.jpg`,
        mimeType: 'image/jpeg',
      });
      setCameraVisible(false);
    } catch (cameraError) {
      showAlert('Foto tidak dapat diambil', cameraError instanceof Error ? cameraError.message : 'Silakan coba lagi.');
    }
  };

  const submit = async () => {
    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    if (!cleanTitle || !cleanDescription) {
      showAlert('Data belum lengkap', 'Isi judul dan detail laporan terlebih dahulu.');
      return;
    }
    setBusy(true);
    let uploadedPhotoPath: string | null = null;
    try {
      const supabase = getSupabase();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error('Sesi akun tidak ditemukan. Silakan masuk kembali.');
      const { data: resident, error: residentError } = await supabase.from('users').select('property_id').eq('id', auth.user.id).single();
      if (residentError) throw residentError;
      if (!resident.property_id) throw new Error('Akun belum terhubung dengan properti kos.');
      if (photo) {
        const response = await fetch(photo.uri);
        if (!response.ok) throw new Error('Foto tidak dapat dibaca dari perangkat.');
        const file = await response.blob();
        if (file.size > MAX_REPORT_PHOTO_SIZE) throw new Error('Ukuran foto maksimal 10 MB.');
        const contentType = photo.mimeType ?? file.type ?? 'image/jpeg';
        if (!contentType.startsWith('image/')) throw new Error('Lampiran harus berupa file foto.');
        const extension = (contentType.split('/')[1] ?? 'jpeg').split(';')[0].replace(/[^a-z0-9]/gi, '') || 'jpg';
        uploadedPhotoPath = `${auth.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;
        const { error: uploadError } = await supabase.storage
          .from(REPORT_PHOTOS_BUCKET)
          .upload(uploadedPhotoPath, file, { contentType, upsert: false });
        if (uploadError) throw uploadError;
      }
      const { data: createdReport, error: insertError } = await supabase.from('maintenance_reports').insert({
        resident_id: auth.user.id,
        property_id: resident.property_id,
        title: cleanTitle,
        description: cleanDescription,
        attachment_path: uploadedPhotoPath,
      }).select('id').single();
      if (insertError) throw insertError;
      uploadedPhotoPath = null;
      void notifyAppEvent('report_created', createdReport.id);
      setTitle('');
      setDescription('');
      setPhoto(null);
      await load();
      showAlert('Laporan terkirim', 'Pemilik kos dapat melihat laporan ini sekarang.');
    } catch (submitError) {
      let message = reportErrorMessage(submitError);
      if (uploadedPhotoPath) {
        try {
          const { error: cleanupError } = await getSupabase().storage
            .from(REPORT_PHOTOS_BUCKET)
            .remove([uploadedPhotoPath]);
          if (cleanupError) message += ` Foto sementara gagal dibersihkan: ${cleanupError.message}`;
        } catch (cleanupError) {
          message += ` Foto sementara gagal dibersihkan: ${cleanupError instanceof Error ? cleanupError.message : 'kesalahan tidak diketahui'}`;
        }
      }
      showAlert('Gagal mengirim laporan', message);
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (report: Report) => {
    const nextStatus: ReportStatus = report.status === 'baru' ? 'diproses' : 'selesai';
    setBusy(true);
    try {
      const { error: updateError } = await getSupabase()
        .from('maintenance_reports')
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', report.id);
      if (updateError) throw updateError;
      void notifyAppEvent('report_status', report.id);
      await load();
    } catch (updateError) {
      showAlert('Status tidak dapat diperbarui', updateError instanceof Error ? updateError.message : 'Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  const filteredReports = filterReports(reports, activeFilter, searchQuery, residentNames);
  const back = () => router.canGoBack() ? router.back() : router.replace(role === 'pemilik' ? '/owner-home' : '/home');

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <Modal
      visible={cameraVisible}
      animationType="slide"
      onRequestClose={() => setCameraVisible(false)}>
      <View style={styles.cameraModal}>
        <StatusBar barStyle="light-content" backgroundColor="#000000" />
        <CameraView
          ref={cameraRef}
          style={styles.cameraPreview}
          facing="back"
          onCameraReady={() => setCameraReady(true)}
          onMountError={(event) => {
            setCameraVisible(false);
            showAlert('Kamera tidak dapat dibuka', event.message);
          }}
        />
        <View style={styles.cameraControls}>
          <TouchableOpacity
            style={styles.cameraClose}
            onPress={() => setCameraVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Tutup kamera">
            <Text style={styles.cameraCloseText}>Tutup</Text>
          </TouchableOpacity>
          <View style={styles.cameraShutterArea}>
            <TouchableOpacity
              style={[styles.cameraShutter, !cameraReady && styles.cameraShutterDisabled]}
              onPress={() => void capturePhoto()}
              disabled={!cameraReady}
              accessibilityRole="button"
              accessibilityLabel="Ambil foto">
              <View style={styles.cameraShutterInner} />
            </TouchableOpacity>
            <Text style={styles.cameraHint}>{cameraReady ? 'Ambil foto' : 'Menyiapkan kamera...'}</Text>
          </View>
        </View>
      </View>
    </Modal>
    <View style={styles.header}>
      <TouchableOpacity style={styles.icon} onPress={back} accessibilityRole="button" accessibilityLabel="Kembali"><ArrowLeft size={20} color="#0F172A" /></TouchableOpacity>
      <View style={styles.headerTitle}><Text style={styles.heading}>{selectedReportId ? 'Detail Laporan' : 'Laporan Penghuni'}</Text><Text style={styles.muted}>{selectedReportId ? 'Detail laporan kerusakan' : role === 'pemilik' ? 'Laporan untuk properti Anda' : 'Laporan kerusakan ke pemilik kos'}</Text></View>
      <TouchableOpacity style={styles.icon} onPress={() => void load()} accessibilityRole="button" accessibilityLabel="Muat ulang"><RefreshCw size={18} color="#2563EB" /></TouchableOpacity>
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      {role === 'penghuni' && !selectedReportId ? <View style={styles.form}>
        <Text style={styles.formTitle}>Buat laporan kerusakan</Text>
        <TextInput underlineColorAndroid="transparent" style={styles.input} value={title} onChangeText={setTitle} placeholder="Contoh: Keran kamar mandi bocor" placeholderTextColor="#94A3B8" maxLength={120} />
        <TextInput underlineColorAndroid="transparent" style={[styles.input, styles.textarea]} value={description} onChangeText={setDescription} placeholder="Jelaskan kerusakan dan lokasinya..." placeholderTextColor="#94A3B8" multiline maxLength={2000} />
        <Text style={styles.photoLabel}>Dokumentasi foto (opsional)</Text>
        <View style={styles.photoActions}>
          <TouchableOpacity style={styles.photoAction} onPress={() => void takePhoto()} disabled={busy} accessibilityRole="button">
            <Camera size={16} color="#2563EB" />
            <Text style={styles.photoActionText}>Ambil foto</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.photoAction} onPress={() => void pickPhoto()} disabled={busy} accessibilityRole="button">
            <ImagePlus size={16} color="#2563EB" />
            <Text style={styles.photoActionText}>Pilih foto</Text>
          </TouchableOpacity>
        </View>
        {photo ? (
          <View style={styles.photoPreviewWrap}>
            <Image source={{ uri: photo.uri }} style={styles.photoPreview} accessibilityLabel="Pratinjau foto kerusakan" />
            <TouchableOpacity
              style={styles.removePhoto}
              onPress={() => setPhoto(null)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Hapus foto">
              <Trash2 size={16} color="#B91C1C" />
            </TouchableOpacity>
            <Text style={styles.photoName} numberOfLines={1}>{photo.fileName || 'Foto kerusakan'}</Text>
          </View>
        ) : null}
        <TouchableOpacity style={styles.submit} disabled={busy} onPress={submit} accessibilityRole="button">
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <><Send size={16} color="#FFFFFF" /><Text style={styles.submitText}>Kirim laporan</Text></>}
        </TouchableOpacity>
      </View> : null}
      {!selectedReportId ? <View style={styles.filters}>
        <View style={styles.searchBox}>
          <Search size={17} color="#64748B" />
          <TextInput
            underlineColorAndroid="transparent"
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Cari laporan..."
            placeholderTextColor="#94A3B8"
            accessibilityLabel="Cari laporan"
            returnKeyType="search"
          />
          {searchQuery ? (
            <TouchableOpacity
              onPress={() => setSearchQuery('')}
              accessibilityRole="button"
              accessibilityLabel="Hapus pencarian">
              <X size={17} color="#64748B" />
            </TouchableOpacity>
          ) : null}
        </View>
        <View style={styles.filterTabs}>
          {REPORT_FILTERS.map((filter) => {
            const isActive = activeFilter === filter;
            return (
              <TouchableOpacity
                key={filter}
                style={[styles.filterTab, isActive && styles.filterTabActive]}
                onPress={() => setActiveFilter(filter)}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}>
                <Text style={[styles.filterTabText, isActive && styles.filterTabTextActive]}>{filter}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View> : null}
      <Text style={styles.sectionTitle}>{selectedReportId ? 'Detail laporan' : role === 'pemilik' ? 'Laporan masuk' : 'Riwayat laporan'}{error ? '' : ' (' + filteredReports.length + ')'}</Text>
      {loading ? <View style={styles.state}><ActivityIndicator size="large" color="#2563EB" /></View> : error ? <View style={styles.state}><Text style={styles.error}>{error}</Text><TouchableOpacity onPress={() => void load()}><Text style={styles.link}>Coba lagi</Text></TouchableOpacity></View> : reports.length === 0 ? <View style={styles.state}><ClipboardList size={28} color="#94A3B8" /><Text style={styles.cardTitle}>{selectedReportId ? 'Laporan tidak ditemukan' : 'Belum ada laporan'}</Text><Text style={styles.muted}>{selectedReportId ? 'Laporan ini mungkin sudah dihapus atau tidak tersedia.' : role === 'pemilik' ? 'Laporan dari penghuni kos Anda akan muncul di sini.' : 'Laporan yang Anda kirim akan tercatat di sini.'}</Text></View> : filteredReports.length === 0 ? <View style={styles.state}><Search size={28} color="#94A3B8" /><Text style={styles.cardTitle}>Laporan tidak ditemukan</Text><Text style={styles.muted}>Coba kata kunci atau kategori lain.</Text></View> : filteredReports.map((report) => <View style={styles.card} key={report.id}>
        <View style={styles.cardTop}><View style={styles.badge}><Wrench size={18} color="#DC2626" /></View><View style={styles.cardHeading}><Text style={styles.cardTitle}>{report.title}</Text><Text style={styles.muted}>{role === 'pemilik' ? residentNames[report.resident_id] ?? 'Penghuni' : ''}{role === 'pemilik' ? ' | ' : ''}{formatLocalizedDate(report.created_at, language, { dateStyle: 'medium', timeStyle: 'short' })}</Text></View></View>
        <Text style={styles.description}>{report.description}</Text>
        {report.attachmentUrl ? (
          <Image
            source={{ uri: report.attachmentUrl }}
            style={styles.reportPhoto}
            resizeMode="cover"
            accessibilityLabel={'Foto dokumentasi ' + report.title}
          />
        ) : null}
        <View style={styles.statusRow}><Clock3 size={15} color={report.status === 'selesai' ? '#15803D' : '#B45309'} /><Text style={[styles.status, report.status === 'selesai' && styles.done]}>{statusText(report.status)}</Text></View>
        {role === 'pemilik' && report.status !== 'selesai' ? <TouchableOpacity style={styles.statusButton} onPress={() => changeStatus(report)} disabled={busy}><CheckCircle2 size={16} color="#FFFFFF" /><Text style={styles.submitText}>{report.status === 'baru' ? 'Tandai diproses' : 'Tandai selesai'}</Text></TouchableOpacity> : null}
      </View>)}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  cameraModal: { flex: 1, backgroundColor: '#000000' }, cameraPreview: { flex: 1 }, cameraControls: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'space-between', paddingTop: 54, paddingBottom: 38 },
  cameraClose: { alignSelf: 'flex-start', marginLeft: 20, minWidth: 64, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: 'rgba(15, 23, 42, 0.65)' }, cameraCloseText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  cameraShutterArea: { alignItems: 'center', gap: 10 }, cameraShutter: { width: 76, height: 76, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: '#FFFFFF', borderRadius: 38 }, cameraShutterDisabled: { opacity: 0.5 }, cameraShutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#FFFFFF' }, cameraHint: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  safe: { flex: 1, backgroundColor: '#F8FAFC' }, header: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }, headerTitle: { flex: 1 }, heading: { color: '#0F172A', fontSize: 16, fontWeight: '800' }, muted: { color: '#64748B', fontSize: 12, lineHeight: 18 },
  content: { padding: 16, gap: 12, paddingBottom: 32 }, filters: { gap: 10 }, searchBox: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12 }, searchInput: { flex: 1, minWidth: 0, color: '#0F172A', fontSize: 13, paddingVertical: 8 }, filterTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, filterTab: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 999 }, filterTabActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' }, filterTabText: { color: '#475569', fontSize: 12, fontWeight: '700' }, filterTabTextActive: { color: '#FFFFFF' }, form: { padding: 16, gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 }, formTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A' }, input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, color: '#0F172A', fontSize: 13 }, textarea: { minHeight: 90, textAlignVertical: 'top' },
  photoLabel: { color: '#334155', fontSize: 12, fontWeight: '700' }, photoActions: { flexDirection: 'row', gap: 8 }, photoAction: { flex: 1, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 10, backgroundColor: '#EFF6FF' }, photoActionText: { color: '#1D4ED8', fontSize: 12, fontWeight: '700' }, photoPreviewWrap: { position: 'relative', alignSelf: 'flex-start', maxWidth: '100%', gap: 5 }, photoPreview: { width: 140, height: 110, borderRadius: 10, backgroundColor: '#F1F5F9' }, removePhoto: { position: 'absolute', top: 6, right: 6, width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: '#FFFFFF' }, photoName: { maxWidth: 140, color: '#64748B', fontSize: 11 },
  submit: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, backgroundColor: '#2563EB' }, submitText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' }, sectionTitle: { marginTop: 4, fontSize: 14, fontWeight: '800', color: '#0F172A' },
  card: { padding: 15, gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14 }, cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 }, badge: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#FEF2F2' }, cardHeading: { flex: 1, gap: 3 }, cardTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A' }, description: { fontSize: 13, lineHeight: 20, color: '#475569' }, reportPhoto: { width: '100%', height: 210, borderRadius: 12, backgroundColor: '#F1F5F9' }, statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 }, status: { fontSize: 12, fontWeight: '700', color: '#B45309' }, done: { color: '#15803D' }, statusButton: { minHeight: 40, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderRadius: 10, backgroundColor: '#15803D' },
  state: { minHeight: 170, padding: 20, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14 }, error: { color: '#B91C1C', fontSize: 13, textAlign: 'center' }, link: { color: '#2563EB', fontSize: 13, fontWeight: '700' },
});
