import { router } from 'expo-router';
import { ArrowLeft, CheckCircle2, Clock3, CreditCard, Receipt, RefreshCw } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';

type Invoice = { id: string; period: string; total: number; due_date: string; status: 'unpaid' | 'pending' | 'paid'; description: string | null };

export default function PaymentScreen() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [userId, setUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error('Silakan masuk untuk melihat tagihan.');
      setUserId(auth.user.id);
      const { data, error: queryError } = await supabase.from('invoices').select('id, period, total, due_date, status, description').eq('resident_id', auth.user.id).order('due_date', { ascending: false });
      if (queryError) throw queryError;
      const { data: confirmations, error: confirmationError } = await supabase.from('payment_confirmations').select('invoice_id').eq('resident_id', auth.user.id);
      if (confirmationError) throw confirmationError;
      const awaitingVerification = new Set((confirmations ?? []).map((item) => item.invoice_id));
      setInvoices(((data ?? []) as Invoice[]).map((invoice) => awaitingVerification.has(invoice.id) && invoice.status === 'unpaid' ? { ...invoice, status: 'pending' } : invoice));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Tagihan gagal dimuat.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const confirmPayment = async (invoiceId: string) => {
    setSending(invoiceId);
    try {
      const { error: insertError } = await getSupabase().from('payment_confirmations').insert({ invoice_id: invoiceId, resident_id: userId, payment_method: 'transfer_manual' });
      if (insertError) throw insertError;
      setInvoices((current) => current.map((invoice) => invoice.id === invoiceId ? { ...invoice, status: 'pending' } : invoice));
      Alert.alert('Konfirmasi terkirim', 'Konfirmasi pembayaran sudah diteruskan untuk diperiksa pengelola.');
    } catch (submitError) {
      Alert.alert('Gagal mengirim konfirmasi', submitError instanceof Error ? submitError.message : 'Silakan coba lagi.');
    } finally { setSending(null); }
  };

  const formatDate = (date: string) => new Date(date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const formatCurrency = (amount: number) => `Rp ${amount.toLocaleString('id-ID')}`;
  const statusLabel = (status: Invoice['status']) => status === 'paid' ? 'Lunas' : status === 'pending' ? 'Menunggu verifikasi' : 'Belum dibayar';

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <View style={styles.header}>
      <TouchableOpacity style={styles.icon} onPress={() => router.canGoBack() ? router.back() : router.replace('/home')}><ArrowLeft size={20} color="#0F172A" /></TouchableOpacity>
      <Text style={styles.heading}>Tagihan & Pembayaran</Text>
      <TouchableOpacity style={styles.icon} onPress={load}><RefreshCw size={17} color="#2563EB" /></TouchableOpacity>
    </View>
    {loading ? <View style={styles.center}><ActivityIndicator size="large" color="#2563EB" /></View> : error ? <View style={styles.center}><Text style={styles.error}>{error}</Text><TouchableOpacity style={styles.retry} onPress={load}><Text style={styles.retryText}>Coba lagi</Text></TouchableOpacity></View> : <ScrollView contentContainerStyle={styles.content}>
      {invoices.length === 0 ? <View style={styles.empty}><Receipt size={28} color="#94A3B8"/><Text style={styles.emptyTitle}>Belum ada tagihan</Text><Text style={styles.sub}>Tagihan yang diterbitkan pengelola akan tampil di sini.</Text></View> : invoices.map((invoice) => <View key={invoice.id} style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.receiptIcon}><CreditCard size={18} color="#2563EB"/></View>
          <View style={{ flex: 1 }}><Text style={styles.period}>{invoice.period}</Text><Text style={styles.sub}>Jatuh tempo {formatDate(invoice.due_date)}</Text></View>
          <View style={[styles.status, invoice.status === 'paid' ? styles.paid : invoice.status === 'pending' ? styles.pending : styles.unpaid]}><Text style={styles.statusText}>{statusLabel(invoice.status)}</Text></View>
        </View>
        <Text style={styles.amount}>{formatCurrency(invoice.total)}</Text>
        {invoice.description ? <Text style={styles.sub}>{invoice.description}</Text> : null}
        {invoice.status === 'unpaid' ? <TouchableOpacity style={styles.confirmButton} disabled={sending === invoice.id} onPress={() => confirmPayment(invoice.id)}>
          {sending === invoice.id ? <ActivityIndicator color="#FFFFFF"/> : <><Clock3 size={16} color="#FFFFFF"/><Text style={styles.confirmText}>Saya sudah membayar · kirim konfirmasi</Text></>}
        </TouchableOpacity> : invoice.status === 'pending' ? <Text style={styles.pendingText}>Menunggu pemeriksaan pengelola.</Text> : <View style={styles.paidRow}><CheckCircle2 size={16} color="#15803D"/><Text style={styles.paidText}>Pembayaran telah dicatat lunas.</Text></View>}
      </View>)}
    </ScrollView>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  heading: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  content: { padding: 16, gap: 12 },
  card: { padding: 16, gap: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  receiptIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' },
  period: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  sub: { fontSize: 12, lineHeight: 18, color: '#64748B' },
  status: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9 },
  paid: { backgroundColor: '#DCFCE7' }, pending: { backgroundColor: '#FEF3C7' }, unpaid: { backgroundColor: '#FEE2E2' },
  statusText: { fontSize: 10, fontWeight: '800', color: '#334155' },
  amount: { fontSize: 24, fontWeight: '900', color: '#1E40AF' },
  confirmButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 11, backgroundColor: '#2563EB' },
  confirmText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  pendingText: { fontSize: 12, color: '#92400E' },
  paidRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  paidText: { fontSize: 12, color: '#15803D' },
  empty: { minHeight: 220, alignItems: 'center', justifyContent: 'center', gap: 11, padding: 24, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  error: { fontSize: 13, color: '#B91C1C', textAlign: 'center' },
  retry: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: '#2563EB' },
  retryText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
});
