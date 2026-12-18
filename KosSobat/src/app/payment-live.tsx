import { router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { ArrowLeft, Camera, CheckCircle2, Clock3, CreditCard, ImagePlus, Receipt, RefreshCw, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { Text, TouchableOpacity } from '../components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getPendingPaymentInvoiceIds, isNetworkError, readOfflineCache, writeOfflineCache, syncQueuedPaymentConfirmations } from '../services/offlineStorage';
import { submitPaymentConfirmation } from '../services/kostService';
import { createPaymentProofSignedUrl, type PaymentProofPhoto } from '../services/paymentProof';
import { getSupabase } from '../services/supabase';
import { formatLocalizedDate, useLanguage, useLocalizedAlert } from '../services/localization';

type Invoice = {
  id: string;
  period: string;
  total: number;
  due_date: string;
  status: 'unpaid' | 'pending' | 'paid';
  description: string | null;
  proofUrl?: string | null;
};

export default function PaymentScreen() {
  const { language } = useLanguage();
  const showAlert = useLocalizedAlert();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [cameraInvoiceId, setCameraInvoiceId] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [proofsByInvoice, setProofsByInvoice] = useState<Record<string, PaymentProofPhoto>>({});
  const [userId, setUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [offlineSavedAt, setOfflineSavedAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    let activeUserId = '';
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const { data: auth, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      const user = auth.session?.user;
      if (!user) throw new Error('Silakan masuk untuk melihat tagihan.');
      activeUserId = user.id;
      setUserId(user.id);
      const previous = await readOfflineCache<Invoice[]>('payments:' + user.id);
      if (previous) {
        const cachedQueue = new Set(await getPendingPaymentInvoiceIds(user.id));
        setInvoices(previous.data.map((invoice) => cachedQueue.has(invoice.id) && invoice.status === 'unpaid' ? { ...invoice, status: 'pending' } : invoice));
        setIsOffline(true);
        setOfflineSavedAt(previous.savedAt);
        setLoading(false);
      }
      try { await syncQueuedPaymentConfirmations(); } catch (syncError) { console.warn('Konfirmasi tanpa koneksi internet masih menunggu:', syncError); }
      const { data, error: queryError } = await supabase.from('invoices').select('id, period, total, due_date, status, description').eq('resident_id', user.id).order('due_date', { ascending: false });
      if (queryError) throw queryError;
      const { data: confirmations, error: confirmationError } = await supabase
        .from('payment_confirmations')
        .select('invoice_id, proof_path, submitted_at')
        .eq('resident_id', user.id)
        .order('submitted_at', { ascending: false });
      if (confirmationError) throw confirmationError;
      const awaitingVerification = new Set((confirmations ?? []).map((item) => item.invoice_id));
      const proofPathByInvoice = new Map<string, string>();
      for (const item of confirmations ?? []) {
        if (item.proof_path && !proofPathByInvoice.has(item.invoice_id)) {
          proofPathByInvoice.set(item.invoice_id, item.proof_path);
        }
      }
      const queuedIds = await getPendingPaymentInvoiceIds(user.id);
      const awaitingIds = new Set([...awaitingVerification, ...queuedIds]);
      const result = await Promise.all(((data ?? []) as Invoice[]).map(async (invoice) => {
        const proofUrl = await createPaymentProofSignedUrl(proofPathByInvoice.get(invoice.id));
        const nextStatus = awaitingIds.has(invoice.id) && invoice.status === 'unpaid' ? 'pending' as const : invoice.status;
        return { ...invoice, status: nextStatus, proofUrl };
      }));
      setInvoices(result);
      await writeOfflineCache(`payments:${user.id}`, result);
      setIsOffline(false);
      setOfflineSavedAt(null);
    } catch (loadError) {
      if (isNetworkError(loadError) && activeUserId) {
        const cached = await readOfflineCache<Invoice[]>(`payments:${activeUserId}`);
        if (cached) {
          const queuedIds = new Set(await getPendingPaymentInvoiceIds(activeUserId));
          setInvoices(cached.data.map((invoice) => queuedIds.has(invoice.id) && invoice.status === 'unpaid' ? { ...invoice, status: 'pending' } : invoice));
          setIsOffline(true);
          setOfflineSavedAt(cached.savedAt);
          setError(null);
        } else {
          setError('Tidak ada koneksi internet dan belum ada tagihan tersimpan. Sambungkan internet lalu coba lagi.');
        }
      } else {
        setError(loadError instanceof Error ? loadError.message : 'Tagihan gagal dimuat.');
      }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const pickProofFromGallery = async (invoiceId: string) => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setProofsByInvoice((current) => ({
          ...current,
          [invoiceId]: { uri: asset.uri, fileName: asset.fileName, mimeType: asset.mimeType },
        }));
      }
    } catch (pickerError) {
      showAlert('Foto tidak dapat dipilih', pickerError instanceof Error ? pickerError.message : 'Silakan coba lagi.');
    }
  };

  const captureProofWithCamera = async (invoiceId: string) => {
    try {
      if (!cameraPermission?.granted) {
        const permission = await requestCameraPermission();
        if (!permission.granted) {
          showAlert(
            'Izin kamera diperlukan',
            permission.canAskAgain
              ? 'Izinkan KosSobat memakai kamera untuk memotret bukti transfer.'
              : 'Aktifkan izin kamera KosSobat melalui pengaturan perangkat atau browser.',
          );
          return;
        }
      }
      setCameraReady(false);
      setCameraInvoiceId(invoiceId);
    } catch (cameraError) {
      showAlert('Kamera tidak dapat dibuka', cameraError instanceof Error ? cameraError.message : 'Silakan coba lagi.');
    }
  };

  const takeCameraPhoto = async () => {
    if (!cameraRef.current || !cameraReady || !cameraInvoiceId) return;
    const targetInvoiceId = cameraInvoiceId;
    try {
      const captured = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (!captured?.uri) throw new Error('Foto tidak berhasil diambil.');
      setProofsByInvoice((current) => ({
        ...current,
        [targetInvoiceId]: {
          uri: captured.uri,
          fileName: `bukti-bayar-${Date.now()}.jpg`,
          mimeType: 'image/jpeg',
        },
      }));
      setCameraInvoiceId(null);
    } catch (cameraError) {
      showAlert('Foto tidak dapat diambil', cameraError instanceof Error ? cameraError.message : 'Silakan coba lagi.');
    }
  };

  const removeProof = (invoiceId: string) => {
    setProofsByInvoice((current) => {
      const next = { ...current };
      delete next[invoiceId];
      return next;
    });
  };

  const confirmPayment = async (invoiceId: string) => {
    const selectedProof = proofsByInvoice[invoiceId];
    if (!selectedProof) {
      showAlert('Bukti pembayaran diperlukan', 'Foto atau pilih bukti transfer/pembayaran terlebih dahulu sebelum mengirim konfirmasi.');
      return;
    }

    setSending(invoiceId);
    try {
      const result = await submitPaymentConfirmation(invoiceId, 'transfer_manual', selectedProof);
      const updated = invoices.map((invoice) => invoice.id === invoiceId
        ? { ...invoice, status: 'pending' as const, proofUrl: selectedProof.uri }
        : invoice);
      setInvoices(updated);
      removeProof(invoiceId);
      if (result.queued) setIsOffline(true);
      if (userId) await writeOfflineCache(`payments:${userId}`, updated);
      showAlert(result.queued ? 'Konfirmasi disimpan sementara' : 'Bukti & konfirmasi terkirim', result.queued
        ? 'Bukti pembayaran disimpan di perangkat dan akan dikirim otomatis saat koneksi kembali.'
        : 'Bukti pembayaran sudah dikirim untuk diperiksa pemilik kos.');
    } catch (submitError) {
      showAlert('Gagal mengirim konfirmasi', submitError instanceof Error ? submitError.message : 'Silakan coba lagi.');
    } finally { setSending(null); }
  };

  const formatDate = (date: string) => formatLocalizedDate(new Date(`${date}T00:00:00`), language, { day: 'numeric', month: 'long', year: 'numeric' });
  const formatCurrency = (amount: number) => `Rp ${amount.toLocaleString('id-ID')}`;
  const statusLabel = (status: Invoice['status']) => status === 'paid' ? 'Lunas' : status === 'pending' ? 'Menunggu verifikasi' : 'Belum dibayar';

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <Modal
      visible={cameraInvoiceId !== null}
      animationType="slide"
      onRequestClose={() => setCameraInvoiceId(null)}>
      <View style={styles.cameraModal}>
        <StatusBar barStyle="light-content" backgroundColor="#000000" />
        <CameraView
          ref={cameraRef}
          style={styles.cameraPreview}
          facing="back"
          onCameraReady={() => setCameraReady(true)}
          onMountError={(event) => {
            setCameraInvoiceId(null);
            showAlert('Kamera tidak dapat dibuka', event.message);
          }}
        />
        <View style={styles.cameraControls}>
          <TouchableOpacity
            style={styles.cameraClose}
            onPress={() => setCameraInvoiceId(null)}
            accessibilityRole="button"
            accessibilityLabel="Tutup kamera">
            <Text style={styles.cameraCloseText}>Tutup</Text>
          </TouchableOpacity>
          <View style={styles.cameraShutterArea}>
            <TouchableOpacity
              style={[styles.cameraShutter, !cameraReady && styles.cameraShutterDisabled]}
              onPress={() => void takeCameraPhoto()}
              disabled={!cameraReady}
              accessibilityRole="button"
              accessibilityLabel="Ambil foto bukti">
              <View style={styles.cameraShutterInner} />
            </TouchableOpacity>
            <Text style={styles.cameraHint}>{cameraReady ? 'Ambil foto' : 'Menyiapkan kamera...'}</Text>
          </View>
        </View>
      </View>
    </Modal>
    <View style={styles.header}>
      <TouchableOpacity style={styles.icon} onPress={() => router.canGoBack() ? router.back() : router.replace('/home')}><ArrowLeft size={20} color="#0F172A" /></TouchableOpacity>
      <Text style={styles.heading}>Tagihan & Pembayaran</Text>
      <TouchableOpacity style={styles.icon} onPress={() => void load()}><RefreshCw size={17} color="#2563EB" /></TouchableOpacity>
    </View>
    {isOffline ? <View style={styles.offlineBanner}><Text style={styles.offlineText}>Tanpa koneksi internet. Menampilkan data tersimpan{offlineSavedAt ? ` (${new Date(offlineSavedAt).toLocaleString('id-ID')})` : ''}. Konfirmasi pembayaran akan dikirim saat perangkat terhubung kembali ke internet.</Text></View> : null}
    {loading ? <View style={styles.center}><ActivityIndicator size="large" color="#2563EB" /></View> : error ? <View style={styles.center}><Text style={styles.error}>{error}</Text><TouchableOpacity style={styles.retry} onPress={() => void load()}><Text style={styles.retryText}>Coba lagi</Text></TouchableOpacity></View> : <ScrollView contentContainerStyle={styles.content}>
      {invoices.length === 0 ? <View style={styles.empty}><Receipt size={28} color="#94A3B8"/><Text style={styles.emptyTitle}>Belum ada tagihan</Text><Text style={styles.sub}>Tagihan yang diterbitkan pengelola akan tampil di sini.</Text></View> : invoices.map((invoice) => {
        const selectedProof = proofsByInvoice[invoice.id];
        const previewUri = selectedProof?.uri ?? invoice.proofUrl ?? null;
        return <View key={invoice.id} style={styles.card}>
          <View style={styles.cardTop}><View style={styles.receiptIcon}><CreditCard size={18} color="#2563EB"/></View><View style={{ flex: 1 }}><Text style={styles.period}>{invoice.period}</Text><Text style={styles.sub}>Jatuh tempo {formatDate(invoice.due_date)}</Text></View><View style={[styles.status, invoice.status === 'paid' ? styles.paid : invoice.status === 'pending' ? styles.pending : styles.unpaid]}><Text style={styles.statusText}>{statusLabel(invoice.status)}</Text></View></View>
          <Text style={styles.amount}>{formatCurrency(invoice.total)}</Text>
          {invoice.description ? <Text style={styles.sub}>{invoice.description}</Text> : null}
          {invoice.status === 'unpaid' ? <>
            <Text style={styles.proofLabel}>Bukti pembayaran (foto / struk transfer)</Text>
            <View style={styles.proofActions}>
              <TouchableOpacity style={styles.proofAction} onPress={() => void captureProofWithCamera(invoice.id)} disabled={sending === invoice.id}>
                <Camera size={15} color="#2563EB" />
                <Text style={styles.proofActionText}>Foto bukti</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.proofAction} onPress={() => void pickProofFromGallery(invoice.id)} disabled={sending === invoice.id}>
                <ImagePlus size={15} color="#2563EB" />
                <Text style={styles.proofActionText}>Pilih dari galeri</Text>
              </TouchableOpacity>
            </View>
            {previewUri ? <View style={styles.proofPreviewWrap}>
              <Image source={{ uri: previewUri }} style={styles.proofPreview} resizeMode="cover" accessibilityLabel="Pratinjau bukti pembayaran" />
              <TouchableOpacity style={styles.removeProof} onPress={() => removeProof(invoice.id)} disabled={sending === invoice.id} accessibilityLabel="Hapus bukti">
                <Trash2 size={15} color="#B91C1C" />
              </TouchableOpacity>
            </View> : null}
            <TouchableOpacity style={styles.confirmButton} disabled={sending === invoice.id} onPress={() => void confirmPayment(invoice.id)}>
              {sending === invoice.id ? <ActivityIndicator color="#FFFFFF"/> : <><Clock3 size={16} color="#FFFFFF"/><Text style={styles.confirmText}>Kirim bukti & konfirmasi bayar</Text></>}
            </TouchableOpacity>
          </> : <>
            {previewUri ? <View style={styles.proofPreviewWrap}>
              <Text style={styles.proofLabel}>Bukti pembayaran terkirim:</Text>
              <Image source={{ uri: previewUri }} style={styles.proofPreview} resizeMode="cover" accessibilityLabel="Bukti pembayaran terkirim" />
            </View> : null}
            {invoice.status === 'pending'
              ? <Text style={styles.pendingText}>Menunggu pemeriksaan bukti pembayaran oleh pengelola.</Text>
              : <View style={styles.paidRow}><CheckCircle2 size={16} color="#15803D"/><Text style={styles.paidText}>Pembayaran telah dicatat lunas.</Text></View>}
          </>}
        </View>;
      })}
    </ScrollView>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' }, header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' }, icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }, heading: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  content: { padding: 16, gap: 12 }, card: { padding: 16, gap: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 }, cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 }, receiptIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }, period: { fontSize: 14, fontWeight: '800', color: '#0F172A' }, sub: { fontSize: 12, lineHeight: 18, color: '#64748B' },
  status: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9 }, paid: { backgroundColor: '#DCFCE7' }, pending: { backgroundColor: '#FEF3C7' }, unpaid: { backgroundColor: '#FEE2E2' }, statusText: { fontSize: 10, fontWeight: '800', color: '#334155' }, amount: { fontSize: 24, fontWeight: '900', color: '#1E40AF' },
  proofLabel: { fontSize: 12, fontWeight: '700', color: '#334155' }, proofActions: { flexDirection: 'row', gap: 8 }, proofAction: { flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 10, backgroundColor: '#EFF6FF' }, proofActionText: { color: '#1D4ED8', fontSize: 12, fontWeight: '700' },
  proofPreviewWrap: { position: 'relative', alignSelf: 'flex-start', gap: 6 }, proofPreview: { width: 160, height: 120, borderRadius: 10, backgroundColor: '#F1F5F9' }, removeProof: { position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  confirmButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 11, backgroundColor: '#2563EB' }, confirmText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' }, pendingText: { fontSize: 12, color: '#92400E' }, paidRow: { flexDirection: 'row', alignItems: 'center', gap: 7 }, paidText: { fontSize: 12, color: '#15803D' },
  empty: { minHeight: 220, alignItems: 'center', justifyContent: 'center', gap: 11, padding: 24, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 }, emptyTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }, error: { fontSize: 13, color: '#B91C1C', textAlign: 'center' }, retry: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: '#2563EB' }, retryText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' }, offlineBanner: { paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#FEF3C7' }, offlineText: { color: '#92400E', fontSize: 12, lineHeight: 17 },
  cameraModal: { flex: 1, backgroundColor: '#000000' },
  cameraPreview: { flex: 1 },
  cameraControls: { paddingHorizontal: 20, paddingVertical: 20, backgroundColor: '#000000', flexDirection: 'row', alignItems: 'center' },
  cameraClose: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: '#1E293B' },
  cameraCloseText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  cameraShutterArea: { flex: 1, alignItems: 'center', gap: 6, marginRight: 52 },
  cameraShutter: { width: 68, height: 68, borderRadius: 34, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  cameraShutterDisabled: { opacity: 0.45 },
  cameraShutterInner: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#FFFFFF' },
  cameraHint: { color: '#E2E8F0', fontSize: 12, fontWeight: '700' },
});
