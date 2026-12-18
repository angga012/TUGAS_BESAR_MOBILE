import { router } from 'expo-router';
import { AlertTriangle, ArrowLeft, BellRing, CheckCircle2, Clock3, Pencil, Plus, Receipt, RefreshCw, Send, UserRound, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { Text, TextInput, TouchableOpacity } from '../components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';
import { notifyAppEvent } from '../services/notification';
import { isMissingVerificationColumnError, verifySingleOwnerSession } from '../services/supabaseAuth';
import { createPaymentProofSignedUrl, paymentProofErrorMessage } from '../services/paymentProof';
import {
  findUnpaidResidentsForMonth,
  getCurrentMonthContext,
  notifyOwnerUnpaidResidentsOncePerDay,
  sendPaymentReminderToResident,
  sortInvoicesByLatestActivity,
  type UnpaidResidentReminder,
} from '../services/paymentReminder';
import { formatLocalizedDate, translateText, useLanguage, useLocalizedAlert } from '../services/localization';

type Resident = { id: string; full_name: string; room: string | null; floor: string | null; verification_status?: string | null };
type Invoice = { id: string; resident_id: string; period: string; total: number; due_date: string; status: 'unpaid' | 'pending' | 'paid'; description: string | null; created_at: string; updated_at?: string | null };
type Confirmation = { invoice_id: string; resident_id: string; submitted_at: string; proof_path: string | null; proofUrl?: string | null };

export default function OwnerPaymentsScreen() {
  const { language } = useLanguage();
  const showAlert = useLocalizedAlert();
  const [ownerId, setOwnerId] = useState('');
  const [residents, setResidents] = useState<Resident[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [confirmations, setConfirmations] = useState<Confirmation[]>([]);
  const [selectedResident, setSelectedResident] = useState<Resident | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [previewProofUrl, setPreviewProofUrl] = useState<string | null>(null);
  const [remindingId, setRemindingId] = useState<string | null>(null);
  const [period, setPeriod] = useState(getCurrentMonthContext().monthLabel);
  const [total, setTotal] = useState('');
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const monthLabel = useMemo(() => getCurrentMonthContext().monthLabel, []);
  const residentNames = useMemo(() => Object.fromEntries(residents.map((resident) => [resident.id, resident.full_name])), [residents]);
  const pendingInvoiceIds = useMemo(() => new Set(confirmations.map((item) => item.invoice_id)), [confirmations]);
  const latestConfirmationByInvoice = useMemo(() => {
    const map = new Map<string, Confirmation>();
    for (const item of confirmations) {
      if (!map.has(item.invoice_id)) map.set(item.invoice_id, item);
    }
    return map;
  }, [confirmations]);
  const unpaidReminders = useMemo(
    () => findUnpaidResidentsForMonth(residents, invoices, pendingInvoiceIds),
    [residents, invoices, pendingInvoiceIds],
  );
  const unconfirmedUnpaidReminders = useMemo(
    () => unpaidReminders.filter((item) => item.status === 'belum_bayar'),
    [unpaidReminders],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { supabase, user } = await verifySingleOwnerSession();
      setOwnerId(user.id);
      const { data: property, error: propertyError } = await supabase
        .from('properties')
        .select('id')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (propertyError) throw propertyError;
      if (!property) throw new Error('Properti kos belum terhubung dengan akun pemilik.');

      let { data: residentRows, error: residentError } = await supabase
        .from('resident_details')
        .select('id, full_name, room, floor, verification_status')
        .eq('property_id', property.id)
        .order('room');
      if (residentError && isMissingVerificationColumnError(residentError)) {
        const fallback = await supabase
          .from('resident_details')
          .select('id, full_name, room, floor')
          .eq('property_id', property.id)
          .order('room');
        residentRows = fallback.data as typeof residentRows;
        residentError = fallback.error;
      }
      if (residentError) throw residentError;
      const residentList = ((residentRows ?? []) as Resident[]).filter(
        (resident) => !resident.verification_status || resident.verification_status === 'approved',
      );
      setResidents(residentList);
      const residentIds = residentList.map((resident) => resident.id);
      if (residentIds.length === 0) {
        setInvoices([]);
        setConfirmations([]);
        return;
      }

      const invoiceQuery = () => supabase.from('invoices')
        .select('id, resident_id, period, total, due_date, status, description, created_at, updated_at')
        .in('resident_id', residentIds);
      const latestInvoices = await invoiceQuery()
        .order('updated_at', { ascending: false })
        .order('created_at', { ascending: false });
      let invoiceRows: unknown[] | null = latestInvoices.data;
      if (latestInvoices.error) {
        const missingUpdatedAt = latestInvoices.error.code === '42703'
          && latestInvoices.error.message.toLowerCase().includes('updated_at');
        if (!missingUpdatedAt) throw latestInvoices.error;
        const fallbackInvoices = await supabase.from('invoices')
          .select('id, resident_id, period, total, due_date, status, description, created_at')
          .in('resident_id', residentIds)
          .order('created_at', { ascending: false });
        if (fallbackInvoices.error) throw fallbackInvoices.error;
        invoiceRows = fallbackInvoices.data;
      }
      const invoiceList = sortInvoicesByLatestActivity((invoiceRows ?? []) as Invoice[]);
      setInvoices(invoiceList);
      const invoiceIds = invoiceList.map((invoice) => invoice.id);
      if (invoiceIds.length === 0) {
        setConfirmations([]);
        const computedReminders = findUnpaidResidentsForMonth(residentList, invoiceList, new Set());
        void notifyOwnerUnpaidResidentsOncePerDay(computedReminders);
        return;
      }
      const { data: confirmationRows, error: confirmationError } = await supabase
        .from('payment_confirmations')
        .select('invoice_id, resident_id, submitted_at, proof_path')
        .in('invoice_id', invoiceIds)
        .order('submitted_at', { ascending: false });
      if (confirmationError) throw confirmationError;
      const confirmationsWithProof = await Promise.all(((confirmationRows ?? []) as Confirmation[]).map(async (item) => ({
        ...item,
        proofUrl: await createPaymentProofSignedUrl(item.proof_path),
      })));
      setConfirmations(confirmationsWithProof);
      const computedReminders = findUnpaidResidentsForMonth(
        residentList,
        invoiceList,
        new Set(confirmationsWithProof.map((item) => item.invoice_id)),
      );
      void notifyOwnerUnpaidResidentsOncePerDay(computedReminders);
    } catch (loadError) {
      setError(paymentProofErrorMessage(loadError, 'Data tagihan gagal dimuat.'));
      setInvoices([]);
      setResidents([]);
      setConfirmations([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCreateModal = (resident: Resident) => {
    setEditingInvoice(null);
    setSelectedResident(resident);
    setPeriod(monthLabel);
    setTotal('');
    setDueDate(new Date().toISOString().slice(0, 10));
    setDescription('');
  };

  const openEditModal = (invoice: Invoice) => {
    setSelectedResident(null);
    setEditingInvoice(invoice);
    setPeriod(invoice.period);
    setTotal(String(invoice.total));
    setDueDate(invoice.due_date);
    setDescription(invoice.description ?? '');
  };

  const closeInvoiceModal = () => {
    setSelectedResident(null);
    setEditingInvoice(null);
  };

  const saveInvoice = async () => {
    if (!selectedResident && !editingInvoice) return;
    const amount = Number(total.replace(/[^0-9]/g, ''));
    if (!period.trim() || !Number.isSafeInteger(amount) || amount < 1 || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      showAlert('Periksa data tagihan', 'Isi periode, nominal lebih dari nol, dan tanggal jatuh tempo dengan format tahun-bulan-tanggal.');
      return;
    }
    setSaving(true);
    try {
      if (editingInvoice) {
        const { error: updateError } = await getSupabase().from('invoices').update({
          period: period.trim(),
          total: amount,
          due_date: dueDate,
          description: description.trim() || null,
        }).eq('id', editingInvoice.id);
        if (updateError) throw updateError;
        closeInvoiceModal();
        setTotal('');
        setDescription('');
        showAlert('Tagihan diperbarui', `Perubahan tagihan ${residentNames[editingInvoice.resident_id] ?? 'penghuni'} berhasil disimpan.`);
        await load();
      } else if (selectedResident) {
        const { data: createdInvoice, error: insertError } = await getSupabase().from('invoices').insert({
          resident_id: selectedResident.id,
          period: period.trim(),
          total: amount,
          due_date: dueDate,
          description: description.trim() || null,
        }).select('id').single();
        if (insertError) throw insertError;
        void notifyAppEvent('invoice_created', createdInvoice.id);
        const targetName = selectedResident.full_name;
        closeInvoiceModal();
        setTotal('');
        setDescription('');
        showAlert('Tagihan diterbitkan', `Tagihan untuk ${targetName} sudah tersedia di halaman pembayaran penghuni.`);
        await load();
      }
    } catch (saveError) {
      showAlert(editingInvoice ? 'Tagihan gagal diperbarui' : 'Tagihan gagal dibuat', saveError instanceof Error ? saveError.message : 'Silakan coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const markPaid = async (invoice: Invoice) => {
    setSaving(true);
    try {
      const { error: updateError } = await getSupabase().from('invoices').update({ status: 'paid' }).eq('id', invoice.id);
      if (updateError) throw updateError;
      await load();
    } catch (updateError) {
      showAlert('Status tagihan gagal diperbarui', updateError instanceof Error ? updateError.message : 'Silakan coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const remindResident = async (reminder: UnpaidResidentReminder) => {
    if (!ownerId) return;
    setRemindingId(reminder.resident.id);
    try {
      await sendPaymentReminderToResident(ownerId, reminder, monthLabel);
      showAlert('Pengingat terkirim', `Informasi tagihan bulan ${monthLabel} telah dikirim ke ${reminder.resident.full_name} melalui pesan dan notifikasi.`);
    } catch (remindError) {
      showAlert('Gagal mengirim pengingat', remindError instanceof Error ? remindError.message : 'Silakan coba lagi.');
    } finally {
      setRemindingId(null);
    }
  };

  const remindAllUnpaid = async () => {
    if (!ownerId || unconfirmedUnpaidReminders.length === 0) return;
    setRemindingId('ALL');
    try {
      await Promise.all(unconfirmedUnpaidReminders.map((item) => sendPaymentReminderToResident(ownerId, item, monthLabel)));
      showAlert('Pengingat terkirim', `Pesan pengingat pembayaran ${monthLabel} berhasil dikirim ke ${unconfirmedUnpaidReminders.length} penghuni.`);
    } catch (remindError) {
      showAlert('Sebagian pengingat gagal dikirim', remindError instanceof Error ? remindError.message : 'Silakan coba lagi.');
    } finally {
      setRemindingId(null);
    }
  };

  const formatCurrency = (amount: number) => `Rp ${amount.toLocaleString('id-ID')}`;
  const formatDate = (date: string) => formatLocalizedDate(new Date(`${date}T00:00:00`), language, { day: 'numeric', month: 'long', year: 'numeric' });

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <View style={styles.header}>
      <TouchableOpacity style={styles.icon} onPress={() => router.canGoBack() ? router.back() : router.replace('/owner-home')} accessibilityRole="button" accessibilityLabel="Kembali"><ArrowLeft size={20} color="#0F172A" /></TouchableOpacity>
      <View style={styles.headerTitle}><Text style={styles.heading}>Tagihan Penghuni</Text><Text style={styles.muted}>Terbitkan tagihan dan periksa pembayaran</Text></View>
      <TouchableOpacity style={styles.icon} onPress={load} accessibilityRole="button" accessibilityLabel="Muat ulang"><RefreshCw size={17} color="#2563EB" /></TouchableOpacity>
    </View>
    {loading ? <View style={styles.center}><ActivityIndicator size="large" color="#2563EB" /></View> : error ? <View style={styles.center}><Text style={styles.error}>{error}</Text><TouchableOpacity style={styles.primaryButton} onPress={load}><Text style={styles.primaryText}>Coba lagi</Text></TouchableOpacity></View> : <ScrollView contentContainerStyle={styles.content}>
      {residents.length > 0 && unpaidReminders.length > 0 ? <View style={styles.reminderCard}>
        <View style={styles.reminderHeader}>
          <View style={styles.reminderIcon}><AlertTriangle size={18} color="#B45309" /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.reminderTitle}>Pengingat otomatis · {monthLabel}</Text>
            <Text style={styles.reminderSubtitle}>{unpaidReminders.length} penghuni belum menyelesaikan pembayaran bulan ini.</Text>
          </View>
        </View>
        {unpaidReminders.map((item) => <View key={item.resident.id} style={styles.reminderRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>{item.resident.full_name} {item.resident.room ? `· Kamar ${item.resident.room}` : ''}</Text>
            <Text style={styles.reminderStatus}>{item.status === 'belum_ditagih' ? 'Belum dibuatkan tagihan bulan ini' : `Belum bayar (${formatCurrency(item.total ?? 0)})`}</Text>
          </View>
          {item.status === 'belum_ditagih' ? (
            <TouchableOpacity style={styles.reminderActionBtn} onPress={() => openCreateModal(item.resident)}>
              <Plus size={13} color="#FFFFFF" /><Text style={styles.smallButtonText}>Buat tagihan</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.remindBtn} disabled={remindingId !== null} onPress={() => void remindResident(item)}>
              {remindingId === item.resident.id ? <ActivityIndicator size="small" color="#FFFFFF" /> : <><BellRing size={13} color="#FFFFFF" /><Text style={styles.smallButtonText}>Ingatkan</Text></>}
            </TouchableOpacity>
          )}
        </View>)}
        {unconfirmedUnpaidReminders.length > 1 ? (
          <TouchableOpacity style={styles.remindAllBtn} disabled={remindingId !== null} onPress={() => void remindAllUnpaid()}>
            {remindingId === 'ALL' ? <ActivityIndicator size="small" color="#B45309" /> : <><BellRing size={14} color="#B45309" /><Text style={styles.remindAllText}>Ingatkan semua yang belum bayar ({unconfirmedUnpaidReminders.length})</Text></>}
          </TouchableOpacity>
        ) : null}
      </View> : null}

      <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Daftar penghuni ({residents.length})</Text><Text style={styles.muted}>Tagihan akan dikirim ke akun penghuni yang dipilih.</Text></View>
      {residents.length === 0 ? <View style={styles.empty}><UserRound size={28} color="#94A3B8" /><Text style={styles.cardTitle}>Belum ada penghuni</Text><Text style={styles.muted}>Penghuni akan muncul setelah mendaftar ke kos Anda.</Text></View> : residents.map((resident) => <View style={styles.residentCard} key={resident.id}>
        <View style={styles.residentIcon}><UserRound size={18} color="#2563EB" /></View>
        <View style={styles.residentInfo}><Text style={styles.cardTitle}>{resident.full_name}</Text><Text style={styles.muted}>Kamar {resident.room ?? '—'} · Lantai {resident.floor ?? '—'}</Text></View>
        <TouchableOpacity style={styles.smallButton} onPress={() => openCreateModal(resident)}><Plus size={15} color="#FFFFFF" /><Text style={styles.smallButtonText}>Buat tagihan</Text></TouchableOpacity>
      </View>)}

      <Text style={[styles.sectionTitle, { marginTop: 12 }]}>Tagihan diterbitkan ({invoices.length})</Text>
      {invoices.length === 0 ? <View style={styles.empty}><Receipt size={28} color="#94A3B8" /><Text style={styles.cardTitle}>Belum ada tagihan</Text><Text style={styles.muted}>Tagihan yang dibuat akan tampil di sini dan di akun penghuni.</Text></View> : invoices.map((invoice) => {
        const isPaid = invoice.status === 'paid';
        const isPending = !isPaid && pendingInvoiceIds.has(invoice.id);
        const confirmation = latestConfirmationByInvoice.get(invoice.id);
        return <View key={invoice.id} style={styles.invoiceCard}>
          <View style={styles.invoiceTop}>
            <View style={styles.receiptIcon}><Receipt size={18} color="#2563EB" /></View>
            <View style={styles.invoiceHeading}><Text style={styles.cardTitle}>{residentNames[invoice.resident_id] ?? 'Penghuni'}</Text><Text style={styles.muted}>{invoice.period} · Jatuh tempo {formatDate(invoice.due_date)}</Text></View>
            <TouchableOpacity style={styles.editInvoiceBtn} onPress={() => openEditModal(invoice)} accessibilityRole="button" accessibilityLabel="Ubah tagihan"><Pencil size={16} color="#2563EB" /></TouchableOpacity>
          </View>
          <Text style={styles.amount}>{formatCurrency(invoice.total)}</Text>
          {invoice.description ? <Text style={styles.muted}>{invoice.description}</Text> : null}
          {confirmation?.proofUrl ? (
            <TouchableOpacity style={styles.proofBox} activeOpacity={0.85} onPress={() => setPreviewProofUrl(confirmation.proofUrl ?? null)}>
              <Image source={{ uri: confirmation.proofUrl }} style={styles.proofThumb} resizeMode="cover" accessibilityLabel={'Bukti pembayaran ' + (residentNames[invoice.resident_id] ?? 'Penghuni')} />
              <View style={{ flex: 1 }}>
                <Text style={styles.proofTitle}>Bukti pembayaran penghuni</Text>
                <Text style={styles.muted}>Dikirim {formatLocalizedDate(confirmation.submitted_at, language, { dateStyle: 'medium', timeStyle: 'short' })}. Ketuk untuk memperbesar.</Text>
              </View>
            </TouchableOpacity>
          ) : confirmation ? (
            <Text style={styles.muted}>Konfirmasi dikirim {formatLocalizedDate(confirmation.submitted_at, language, { dateStyle: 'medium', timeStyle: 'short' })} (tanpa lampiran foto).</Text>
          ) : null}
          <View style={styles.statusRow}><Clock3 size={15} color={isPaid ? '#15803D' : isPending ? '#B45309' : '#64748B'} /><Text style={[styles.statusText, isPaid ? styles.paidText : isPending ? styles.pendingText : null]}>{isPaid ? 'Lunas' : isPending ? 'Menunggu verifikasi pembayaran' : 'Belum dibayar'}</Text></View>
          {isPending ? <TouchableOpacity style={styles.markPaid} disabled={saving} onPress={() => markPaid(invoice)}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <><CheckCircle2 size={16} color="#FFFFFF" /><Text style={styles.smallButtonText}>Konfirmasi lunas</Text></>}</TouchableOpacity> : null}
        </View>;
      })}
    </ScrollView>}

    <Modal visible={Boolean(previewProofUrl)} transparent animationType="fade" onRequestClose={() => setPreviewProofUrl(null)}>
      <View style={styles.proofModalBackdrop}>
        <TouchableOpacity style={styles.proofModalClose} onPress={() => setPreviewProofUrl(null)} accessibilityRole="button" accessibilityLabel="Tutup pratinjau bukti">
          <X size={20} color="#FFFFFF" />
        </TouchableOpacity>
        {previewProofUrl ? <Image source={{ uri: previewProofUrl }} style={styles.proofModalImage} resizeMode="contain" /> : null}
      </View>
    </Modal>

    <Modal visible={Boolean(selectedResident || editingInvoice)} transparent animationType="fade" onRequestClose={closeInvoiceModal}>
      <View style={styles.modalBackdrop}><View style={styles.modalCard}>
        <Text style={styles.modalTitle}>{editingInvoice ? 'Ubah tagihan' : 'Buat tagihan'}</Text>
        <Text style={styles.muted}>{editingInvoice ? `${residentNames[editingInvoice.resident_id] ?? 'Penghuni'} · ${editingInvoice.period}` : `${selectedResident?.full_name} · Kamar ${selectedResident?.room ?? '—'}`}</Text>
        <TextInput underlineColorAndroid="transparent" style={styles.input} value={translateText(period, language)} onChangeText={setPeriod} placeholder="Periode, contoh: Desember 2026" placeholderTextColor="#94A3B8" />
        <TextInput underlineColorAndroid="transparent" style={styles.input} value={total} onChangeText={setTotal} placeholder="Nominal, contoh: 750000" placeholderTextColor="#94A3B8" keyboardType="number-pad" />
        <TextInput underlineColorAndroid="transparent" style={styles.input} value={dueDate} onChangeText={setDueDate} placeholder="Jatuh tempo: YYYY-MM-DD" placeholderTextColor="#94A3B8" />
        <TextInput underlineColorAndroid="transparent" style={[styles.input, styles.textarea]} value={description} onChangeText={setDescription} placeholder="Keterangan (opsional)" placeholderTextColor="#94A3B8" multiline maxLength={500} />
        <View style={styles.modalActions}><TouchableOpacity style={styles.cancelButton} onPress={closeInvoiceModal}><Text style={styles.cancelText}>Batal</Text></TouchableOpacity><TouchableOpacity style={styles.primaryButton} disabled={saving} onPress={saveInvoice}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <><Send size={15} color="#FFFFFF" /><Text style={styles.primaryText}>{editingInvoice ? 'Simpan' : 'Terbitkan'}</Text></>}</TouchableOpacity></View>
      </View></View>
    </Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' }, header: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' }, icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }, headerTitle: { flex: 1 }, heading: { color: '#0F172A', fontSize: 16, fontWeight: '800' }, muted: { color: '#64748B', fontSize: 12, lineHeight: 18 },
  content: { padding: 16, gap: 10, paddingBottom: 32 },
  reminderCard: { padding: 14, gap: 10, borderRadius: 15, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A' },
  reminderHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reminderIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center' },
  reminderTitle: { color: '#92400E', fontSize: 14, fontWeight: '800' },
  reminderSubtitle: { color: '#B45309', fontSize: 11, lineHeight: 16 },
  reminderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#FDE68A' },
  reminderStatus: { color: '#B45309', fontSize: 11, marginTop: 2 },
  reminderActionBtn: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, borderRadius: 9, backgroundColor: '#2563EB' },
  remindBtn: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, borderRadius: 9, backgroundColor: '#D97706' },
  remindAllBtn: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, borderWidth: 1, borderColor: '#F59E0B', backgroundColor: '#FEF3C7' },
  remindAllText: { color: '#B45309', fontSize: 12, fontWeight: '800' },
  sectionHead: { gap: 3 }, sectionTitle: { marginTop: 4, color: '#0F172A', fontSize: 15, fontWeight: '800' }, residentCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14 }, residentIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#EFF6FF' }, residentInfo: { flex: 1, gap: 2 }, cardTitle: { color: '#0F172A', fontSize: 13, fontWeight: '800' }, smallButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 9, backgroundColor: '#2563EB' }, smallButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  invoiceCard: { padding: 15, gap: 9, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14 }, invoiceTop: { flexDirection: 'row', alignItems: 'center', gap: 10 }, receiptIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#EFF6FF' }, invoiceHeading: { flex: 1, gap: 2 }, editInvoiceBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }, amount: { color: '#1E40AF', fontSize: 22, fontWeight: '900' },
  proofBox: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0' },
  proofThumb: { width: 64, height: 64, borderRadius: 9, backgroundColor: '#E2E8F0' },
  proofTitle: { color: '#0F172A', fontSize: 12, fontWeight: '800', marginBottom: 2 },
  proofModalBackdrop: { flex: 1, backgroundColor: '#0F172AE6', justifyContent: 'center', alignItems: 'center', padding: 16 },
  proofModalClose: { position: 'absolute', top: 48, right: 20, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  proofModalImage: { width: '100%', height: '80%' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 }, statusText: { color: '#475569', fontSize: 12, fontWeight: '700' }, paidText: { color: '#15803D' }, pendingText: { color: '#B45309' }, markPaid: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 10, backgroundColor: '#15803D' },
  empty: { minHeight: 150, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 }, error: { color: '#B91C1C', fontSize: 13, textAlign: 'center' }, primaryButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#2563EB' }, primaryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#0F172A88' }, modalCard: { gap: 11, padding: 18, backgroundColor: '#FFFFFF', borderRadius: 18 }, modalTitle: { color: '#0F172A', fontSize: 18, fontWeight: '900' }, input: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, color: '#0F172A', fontSize: 13 }, textarea: { minHeight: 75, paddingVertical: 10, textAlignVertical: 'top' }, modalActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10, marginTop: 3 }, cancelButton: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 15 }, cancelText: { color: '#475569', fontWeight: '700', fontSize: 12 },
});
