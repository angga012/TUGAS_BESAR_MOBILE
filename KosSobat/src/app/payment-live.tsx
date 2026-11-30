import { router } from 'expo-router';
import { ArrowLeft, CheckCircle2, Clock3, CreditCard, Receipt, RefreshCw } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getPendingPaymentInvoiceIds, isNetworkError, readOfflineCache, writeOfflineCache, syncQueuedPaymentConfirmations } from '../services/offlineStorage';
import { submitPaymentConfirmation } from '../services/kostService';
import { getSupabase } from '../services/supabase';

type Invoice = { id: string; period: string; total: number; due_date: string; status: 'unpaid' | 'pending' | 'paid'; description: string | null };

export default function PaymentScreen() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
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
      try { await syncQueuedPaymentConfirmations(); } catch (syncError) { console.warn('Konfirmasi offline masih menunggu:', syncError); }
      const { data, error: queryError } = await supabase.from('invoices').select('id, period, total, due_date, status, description').eq('resident_id', user.id).order('due_date', { ascending: false });
      if (queryError) throw queryError;
      const { data: confirmations, error: confirmationError } = await supabase.from('payment_confirmations').select('invoice_id').eq('resident_id', user.id);
      if (confirmationError) throw confirmationError;
      const awaitingVerification = new Set((confirmations ?? []).map((item) => item.invoice_id));
      const queuedIds = await getPendingPaymentInvoiceIds(user.id);
      const awaitingIds = new Set([...awaitingVerification, ...queuedIds]);
      const result = ((data ?? []) as Invoice[]).map((invoice) => awaitingIds.has(invoice.id) && invoice.status === 'unpaid' ? { ...invoice, status: 'pending' as const } : invoice);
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
  const confirmPayment = async (invoiceId: string) => {
    setSending(invoiceId);
    try {
      const result = await submitPaymentConfirmation(invoiceId, 'transfer_manual');
      const updated = invoices.map((invoice) => invoice.id === invoiceId ? { ...invoice, status: 'pending' as const } : invoice);
      setInvoices(updated);
      if (result.queued) setIsOffline(true);
      if (userId) await writeOfflineCache(`payments:${userId}`, updated);
      Alert.alert(result.queued ? 'Konfirmasi disimpan sementara' : 'Konfirmasi terkirim', result.queued
        ? 'Konfirmasi disimpan di perangkat dan akan dikirim otomatis saat koneksi kembali.'
        : 'Konfirmasi pembayaran sudah diteruskan untuk diperiksa pengelola.');
    } catch (submitError) {
      Alert.alert('Gagal mengirim konfirmasi', submitError instanceof Error ? submitError.message : 'Silakan coba lagi.');
    } finally { setSending(null); }
  };

  const formatDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const formatCurrency = (amount: number) => `Rp ${amount.toLocaleString('id-ID')}`;
  const statusLabel = (status: Invoice['status']) => status === 'paid' ? 'Lunas' : status === 'pending' ? 'Menunggu verifikasi' : 'Belum dibayar';

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <View style={styles.header}>
      <TouchableOpacity style={styles.icon} onPress={() => router.canGoBack() ? router.back() : router.replace('/home')}><ArrowLeft size={20} color="#0F172A" /></TouchableOpacity>
      <Text style={styles.heading}>Tagihan & Pembayaran</Text>
      <TouchableOpacity style={styles.icon} onPress={() => void load()}><RefreshCw size={17} color="#2563EB" /></TouchableOpacity>
    </View>
    {isOffline ? <View style={styles.offlineBanner}><Text style={styles.offlineText}>Mode offline. Menampilkan data tersimpan{offlineSavedAt ? ` (${new Date(offlineSavedAt).toLocaleString('id-ID')})` : ''}. Konfirmasi pembayaran akan dikirim saat online.</Text></View> : null}
    {loading ? <View style={styles.center}><ActivityIndicator size="large" color="#2563EB" /></View> : error ? <View style={styles.center}><Text style={styles.error}>{error}</Text><TouchableOpacity style={styles.retry} onPress={() => void load()}><Text style={styles.retryText}>Coba lagi</Text></TouchableOpacity></View> : <ScrollView contentContainerStyle={styles.content}>
      {invoices.length === 0 ? <View style={styles.empty}><Receipt size={28} color="#94A3B8"/><Text style={styles.emptyTitle}>Belum ada tagihan</Text><Text style={styles.sub}>Tagihan yang diterbitkan pengelola akan tampil di sini.</Text></View> : invoices.map((invoice) => <View key={invoice.id} style={styles.card}>
        <View style={styles.cardTop}><View style={styles.receiptIcon}><CreditCard size={18} color="#2563EB"/></View><View style={{ flex: 1 }}><Text style={styles.period}>{invoice.period}</Text><Text style={styles.sub}>Jatuh tempo {formatDate(invoice.due_date)}</Text></View><View style={[styles.status, invoice.status === 'paid' ? styles.paid : invoice.status === 'pending' ? styles.pending : styles.unpaid]}><Text style={styles.statusText}>{statusLabel(invoice.status)}</Text></View></View>
        <Text style={styles.amount}>{formatCurrency(invoice.total)}</Text>
        {invoice.description ? <Text style={styles.sub}>{invoice.description}</Text> : null}
        {invoice.status === 'unpaid' ? <TouchableOpacity style={styles.confirmButton} disabled={sending === invoice.id} onPress={() => void confirmPayment(invoice.id)}>{sending === invoice.id ? <ActivityIndicator color="#FFFFFF"/> : <><Clock3 size={16} color="#FFFFFF"/><Text style={styles.confirmText}>Saya sudah membayar</Text></>}</TouchableOpacity> : invoice.status === 'pending' ? <Text style={styles.pendingText}>Menunggu pemeriksaan pengelola.</Text> : <View style={styles.paidRow}><CheckCircle2 size={16} color="#15803D"/><Text style={styles.paidText}>Pembayaran telah dicatat lunas.</Text></View>}
      </View>)}
    </ScrollView>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' }, header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' }, icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }, heading: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  content: { padding: 16, gap: 12 }, card: { padding: 16, gap: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 }, cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 }, receiptIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }, period: { fontSize: 14, fontWeight: '800', color: '#0F172A' }, sub: { fontSize: 12, lineHeight: 18, color: '#64748B' },
  status: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9 }, paid: { backgroundColor: '#DCFCE7' }, pending: { backgroundColor: '#FEF3C7' }, unpaid: { backgroundColor: '#FEE2E2' }, statusText: { fontSize: 10, fontWeight: '800', color: '#334155' }, amount: { fontSize: 24, fontWeight: '900', color: '#1E40AF' }, confirmButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 11, backgroundColor: '#2563EB' }, confirmText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' }, pendingText: { fontSize: 12, color: '#92400E' }, paidRow: { flexDirection: 'row', alignItems: 'center', gap: 7 }, paidText: { fontSize: 12, color: '#15803D' },
  empty: { minHeight: 220, alignItems: 'center', justifyContent: 'center', gap: 11, padding: 24, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }, error: { fontSize: 13, color: '#B91C1C', textAlign: 'center' }, retry: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: '#2563EB' }, retryText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' }, offlineBanner: { paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#FEF3C7' }, offlineText: { color: '#92400E', fontSize: 12, lineHeight: 17 },
});
