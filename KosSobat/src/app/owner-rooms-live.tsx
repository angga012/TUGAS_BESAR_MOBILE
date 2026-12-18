import { router } from 'expo-router';
import { ArrowLeft, CheckCircle2, Clock3, Home, Mail, MapPin, MessageSquare, Pencil, Phone, RefreshCw, Search, Trash2, User, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Modal, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { BlueBadge } from '../components/BlueBadge';
import { OwnerRoomStats } from '../components/OwnerRoomStats';
import { Text, TextInput, TouchableOpacity } from '../components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useUnreadMessages } from '../hooks/useUnreadMessages';
import { isRoomOccupied, parseRoomNumber } from '../services/roomAssignment';
import {
  approveResidentRegistration,
  deleteResidentAccount,
  isMissingVerificationColumnError,
  vacateResidentRoom,
  verifySingleOwnerSession,
} from '../services/supabaseAuth';

type Resident = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  origin_address: string | null;
  room: string | null;
  floor: string | null;
  requested_room?: string | null;
  requested_floor?: string | null;
  verification_status?: string | null;
  activity_status: string | null;
  institution: string | null;
};

export default function OwnerRoomsScreen() {
  const { unreadCount: unreadChatCount } = useUnreadMessages();
  const [propertyName, setPropertyName] = useState('');
  const [propertyId, setPropertyId] = useState('');
  const [registeredRoomCount, setRegisteredRoomCount] = useState(0);
  const [registeredFloorCount, setRegisteredFloorCount] = useState(0);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingResident, setEditingResident] = useState<Resident | null>(null);
  const [assignmentMode, setAssignmentMode] = useState<'edit' | 'approve'>('edit');
  const [editRoom, setEditRoom] = useState('');
  const [editFloor, setEditFloor] = useState('');
  const [assignmentError, setAssignmentError] = useState<string | null>(null);
  const [isSavingAssignment, setIsSavingAssignment] = useState(false);
  const [removalResident, setRemovalResident] = useState<Resident | null>(null);
  const [removalError, setRemovalError] = useState<string | null>(null);
  const [isProcessingRemoval, setIsProcessingRemoval] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { supabase, user } = await verifySingleOwnerSession();
      const { data: property, error: propertyError } = await supabase
        .from('properties')
        .select('id, name, room_count, floor_count')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (propertyError) throw propertyError;
      if (!property) {
        setPropertyId('');
        setPropertyName('');
        setRegisteredRoomCount(0);
        setRegisteredFloorCount(0);
        setResidents([]);
        return;
      }
      setPropertyId(property.id);
      setPropertyName(property.name);
      setRegisteredRoomCount(property.room_count);
      setRegisteredFloorCount(property.floor_count);
      let residentsResult = await supabase
        .from('resident_details')
        .select('id, full_name, email, phone, origin_address, room, floor, requested_room, requested_floor, verification_status, activity_status, institution')
        .eq('property_id', property.id)
        .order('room');
      if (
        residentsResult.error &&
        (isMissingVerificationColumnError(residentsResult.error) ||
          residentsResult.error.message?.toLowerCase().includes('requested_'))
      ) {
        residentsResult = await supabase
          .from('resident_details')
          .select('id, full_name, email, phone, origin_address, room, floor, activity_status, institution')
          .eq('property_id', property.id)
          .order('room') as typeof residentsResult;
      }
      if (residentsResult.error) throw residentsResult.error;
      setResidents((residentsResult.data ?? []) as Resident[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Data penghuni gagal dimuat.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const pendingResidents = residents.filter((resident) => resident.verification_status === 'pending');
  const approvedResidents = residents.filter(
    (resident) => !resident.verification_status || resident.verification_status === 'approved',
  );

  const openAssignmentEditor = (resident: Resident, mode: 'edit' | 'approve' = 'edit') => {
    setEditingResident(resident);
    setAssignmentMode(mode);
    setEditRoom(mode === 'approve' ? (resident.requested_room ?? resident.room ?? '') : (resident.room ?? ''));
    setEditFloor(mode === 'approve' ? (resident.requested_floor ?? resident.floor ?? '') : (resident.floor ?? ''));
    setAssignmentError(null);
  };

  const openRemovalModal = (resident: Resident) => {
    setRemovalResident(resident);
    setRemovalError(null);
  };

  const saveAssignment = async () => {
    if (!editingResident || !propertyId) return;
    const room = parseRoomNumber(editRoom);
    const floor = parseRoomNumber(editFloor);
    if (room === null || floor === null) {
      setAssignmentError('Nomor kamar dan lantai harus berupa angka.');
      return;
    }

    if (!Number.isSafeInteger(room) || room < 1 || room > registeredRoomCount) {
      setAssignmentError(`Nomor kamar harus antara 1 dan ${registeredRoomCount}.`);
      return;
    }
    if (!Number.isSafeInteger(floor) || floor < 1 || floor > registeredFloorCount) {
      setAssignmentError(`Nomor lantai harus antara 1 dan ${registeredFloorCount}.`);
      return;
    }
    if (isRoomOccupied(approvedResidents, room, floor, editingResident.id)) {
      setAssignmentError(`Kamar ${room} lantai ${floor} sudah ditempati. Pilih kamar lain.`);
      return;
    }

    setIsSavingAssignment(true);
    setAssignmentError(null);
    try {
      if (assignmentMode === 'approve') {
        await approveResidentRegistration(editingResident.id, {
          room: String(room),
          floor: String(floor),
        });
        setResidents((current) =>
          current.map((resident) =>
            resident.id === editingResident.id
              ? {
                  ...resident,
                  room: String(room),
                  floor: String(floor),
                  requested_room: null,
                  requested_floor: null,
                  verification_status: 'approved',
                }
              : resident,
          ),
        );
      } else {
        const { supabase } = await verifySingleOwnerSession();
        const { data: updated, error } = await supabase
          .from('resident_details')
          .update({ room: String(room), floor: String(floor) })
          .eq('id', editingResident.id)
          .eq('property_id', propertyId)
          .select('id')
          .maybeSingle();
        if (error) throw error;
        if (!updated) throw new Error('Penempatan penghuni tidak ditemukan atau tidak dapat diperbarui.');

        setResidents((current) => current.map((resident) => resident.id === editingResident.id
          ? { ...resident, room: String(room), floor: String(floor) }
          : resident));
      }
      setEditingResident(null);
    } catch (saveError) {
      setAssignmentError(getErrorMessage(saveError, 'Kamar dan lantai gagal diperbarui. Silakan coba lagi.'));
    } finally {
      setIsSavingAssignment(false);
    }
  };

  const handleVacateRoomOnly = async () => {
    if (!removalResident) return;
    setIsProcessingRemoval(true);
    setRemovalError(null);
    try {
      await vacateResidentRoom(removalResident.id);
      setResidents((current) =>
        current.map((resident) =>
          resident.id === removalResident.id
            ? { ...resident, room: null, floor: null }
            : resident,
        ),
      );
      setRemovalResident(null);
    } catch (actionError) {
      setRemovalError(getErrorMessage(actionError, 'Kamar penghuni gagal dikosongkan.'));
    } finally {
      setIsProcessingRemoval(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!removalResident) return;
    setIsProcessingRemoval(true);
    setRemovalError(null);
    try {
      await deleteResidentAccount(removalResident.id);
      setResidents((current) => current.filter((resident) => resident.id !== removalResident.id));
      setRemovalResident(null);
    } catch (actionError) {
      setRemovalError(getErrorMessage(actionError, 'Akun penghuni gagal dihapus.'));
    } finally {
      setIsProcessingRemoval(false);
    }
  };

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  const matchesSearch = (resident: Resident) => [
    resident.full_name,
    resident.email ?? '',
    resident.phone ?? '',
    resident.room ?? '',
    resident.floor ?? '',
    resident.requested_room ?? '',
    resident.requested_floor ?? '',
    resident.activity_status ?? '',
    resident.institution ?? '',
    resident.origin_address ?? '',
  ].join(' ').toLocaleLowerCase().includes(normalizedSearch);
  const filteredPendingResidents = pendingResidents.filter(matchesSearch);
  const filteredResidents = approvedResidents.filter(matchesSearch);
  const occupiedRoomCount = new Set(
    approvedResidents
      .filter((resident) => resident.room && resident.floor)
      .map((resident) => `${resident.floor}:${resident.room}`),
  ).size;
  const vacantRoomCount = Math.max(registeredRoomCount - occupiedRoomCount, 0);

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
      <TouchableOpacity style={styles.iconButton} onPress={() => router.canGoBack() ? router.back() : router.replace('/owner-home')}><ArrowLeft size={20} color="#0F172A" /></TouchableOpacity>
      <View style={styles.headerCopy}><Text style={styles.heading}>Penghuni</Text><Text style={styles.propertySubtitle}>{(propertyName || 'KOST SOBAT').toLocaleUpperCase()}</Text></View>
      <TouchableOpacity style={styles.iconButton} onPress={load}><RefreshCw size={17} color="#2563EB" /></TouchableOpacity>
    </View>
    {loading ? <View style={styles.center}><ActivityIndicator size="large" color="#2563EB" /></View> : error ? <View style={styles.center}><Text style={styles.error}>{error}</Text><TouchableOpacity style={styles.retry} onPress={load}><Text style={styles.retryText}>Coba lagi</Text></TouchableOpacity></View> : <ScrollView contentContainerStyle={styles.content}>
      <OwnerRoomStats occupiedCount={occupiedRoomCount} />
      <View style={styles.vacantSummaryCard}>
        <Text style={styles.vacantSummaryText}>Kamar kosong tersedia</Text>
        <Text style={styles.vacantSummaryCount}>{vacantRoomCount} / {registeredRoomCount}</Text>
      </View>
      <View style={styles.searchBox}>
        <Search size={17} color="#64748B" />
        <TextInput
          underlineColorAndroid="transparent"
          style={styles.searchInput}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Cari nama, kamar, atau kontak..."
          placeholderTextColor="#94A3B8"
          accessibilityLabel="Cari penghuni"
          returnKeyType="search"
        />
        {searchQuery ? (
          <TouchableOpacity onPress={() => setSearchQuery('')} accessibilityRole="button" accessibilityLabel="Hapus pencarian">
            <X size={17} color="#64748B" />
          </TouchableOpacity>
        ) : null}
      </View>
      {filteredPendingResidents.length > 0 ? (
        <View style={styles.pendingSection}>
          <View style={styles.pendingSectionHeader}>
            <Clock3 size={16} color="#B45309" />
            <Text style={styles.pendingSectionTitle}>Menunggu verifikasi ({filteredPendingResidents.length})</Text>
          </View>
          {filteredPendingResidents.map((resident) => (
            <View key={resident.id} style={styles.pendingCard}>
              <View style={styles.pendingHeaderRow}>
                <View style={styles.pendingIcon}><Clock3 size={18} color="#B45309" /></View>
                <View style={styles.residentInfo}>
                  <Text style={styles.roomName}>{resident.full_name}</Text>
                  <Text style={styles.pendingRoomText}>
                    Pilihan: Kamar {resident.requested_room ?? resident.room ?? '—'} · Lantai {resident.requested_floor ?? resident.floor ?? '—'}
                  </Text>
                  <Text style={styles.residentDetail}>{resident.activity_status || 'Pekerjaan belum diisi'}{resident.institution ? ` · ${resident.institution}` : ''}</Text>
                  <View style={styles.residentContact}><Mail size={13} color="#64748B"/><Text style={styles.residentDetail}>{resident.email || 'Alamat surel belum diisi'}</Text></View>
                  <View style={styles.residentContact}><Phone size={13} color="#64748B"/><Text style={styles.residentDetail}>{resident.phone || 'Nomor telepon belum diisi'}</Text></View>
                  <View style={styles.residentContact}><MapPin size={13} color="#64748B"/><Text style={styles.residentDetail}>{resident.origin_address || 'Alamat asal belum diisi'}</Text></View>
                </View>
              </View>
              <View style={styles.pendingActions}>
                <TouchableOpacity
                  style={styles.rejectButton}
                  onPress={() => openRemovalModal(resident)}
                  accessibilityRole="button"
                  accessibilityLabel={`Tolak pendaftaran ${resident.full_name}`}>
                  <X size={15} color="#B91C1C" />
                  <Text style={styles.rejectButtonText}>Tolak</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.approveButton}
                  onPress={() => openAssignmentEditor(resident, 'approve')}
                  accessibilityRole="button"
                  accessibilityLabel={`Verifikasi dan terima ${resident.full_name}`}>
                  <CheckCircle2 size={15} color="#FFFFFF" />
                  <Text style={styles.approveButtonText}>Verifikasi & Terima</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      <Text style={styles.sectionTitle}>Daftar penghuni ({filteredResidents.length})</Text>
      {filteredResidents.map((resident) => (
        <View key={resident.id} style={styles.residentCard}>
          <View style={styles.roomIcon}><User size={18} color="#2563EB" /></View>
          <View style={styles.residentInfo}>
            <Text style={styles.roomName}>{resident.full_name}</Text>
            <Text style={styles.sub}>
              {resident.room && resident.floor ? `Kamar ${resident.room} · Lantai ${resident.floor}` : 'Belum menempati kamar (kosong)'}
            </Text>
            <Text style={styles.residentDetail}>{resident.activity_status || 'Pekerjaan belum diisi'}{resident.institution ? ` · ${resident.institution}` : ''}</Text>
            <View style={styles.residentContact}><Mail size={13} color="#64748B"/><Text style={styles.residentDetail}>{resident.email || 'Alamat surel belum diisi'}</Text></View>
            <TouchableOpacity style={styles.residentContact} disabled={!resident.phone} onPress={() => resident.phone && void Linking.openURL('tel:' + resident.phone.replace(/[^+0-9]/g, ''))} accessibilityRole="button" accessibilityLabel={'Telepon ' + resident.full_name}><Phone size={13} color={resident.phone ? "#2563EB" : "#64748B"}/><Text style={styles.residentDetail}>{resident.phone || 'Nomor telepon belum diisi'}{resident.phone ? ' | Tekan untuk menelepon' : ''}</Text></TouchableOpacity>
            <View style={styles.residentContact}><MapPin size={13} color="#64748B"/><Text style={styles.residentDetail}>{resident.origin_address || 'Alamat asal belum diisi'}</Text></View>
          </View>
          <View style={styles.cardActionColumn}>
            <TouchableOpacity
              style={styles.editResidentButton}
              onPress={() => openAssignmentEditor(resident, 'edit')}
              accessibilityRole="button"
              accessibilityLabel={`Edit kamar dan lantai ${resident.full_name}`}>
              <Pencil size={16} color="#2563EB" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.deleteResidentButton}
              onPress={() => openRemovalModal(resident)}
              accessibilityRole="button"
              accessibilityLabel={`Keluarkan atau hapus akun ${resident.full_name}`}>
              <Trash2 size={16} color="#DC2626" />
            </TouchableOpacity>
          </View>
        </View>
      ))}
      {approvedResidents.length === 0 ? <View style={styles.empty}><User size={28} color="#94A3B8"/><Text style={styles.emptyTitle}>Belum ada penghuni aktif</Text><Text style={styles.sub}>Penghuni yang sudah diverifikasi akan muncul di sini.</Text></View> : filteredResidents.length === 0 ? <View style={styles.empty}><Search size={28} color="#94A3B8"/><Text style={styles.emptyTitle}>Penghuni tidak ditemukan</Text><Text style={styles.sub}>Coba nama, kamar, atau kata kunci lain.</Text></View> : null}
    </ScrollView>}
    <Modal
      visible={editingResident !== null}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isSavingAssignment) setEditingResident(null);
      }}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>
            {assignmentMode === 'approve' ? 'Verifikasi & Tetapkan Kamar' : 'Ubah Kamar & Lantai'}
          </Text>
          {editingResident ? <Text style={styles.modalDescription}>{editingResident.full_name}</Text> : null}
          <Text style={styles.fieldLabel}>Nomor kamar</Text>
          <TextInput
            style={styles.formInput}
            value={editRoom}
            onChangeText={(value) => setEditRoom(value.replace(/\D/g, '').slice(0, 4))}
            keyboardType="number-pad"
            maxLength={4}
            placeholder={`1 - ${registeredRoomCount}`}
            accessibilityLabel="Nomor kamar"
          />
          <Text style={styles.fieldLabel}>Lantai</Text>
          <TextInput
            style={styles.formInput}
            value={editFloor}
            onChangeText={(value) => setEditFloor(value.replace(/\D/g, '').slice(0, 3))}
            keyboardType="number-pad"
            maxLength={3}
            placeholder={`1 - ${registeredFloorCount}`}
            accessibilityLabel="Lantai"
          />
          {assignmentError ? <Text style={styles.error}>{assignmentError}</Text> : null}
          <View style={styles.modalActions}>
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => setEditingResident(null)}
              disabled={isSavingAssignment}
              accessibilityRole="button">
              <Text style={styles.cancelText}>Batal</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.saveButton}
              onPress={() => void saveAssignment()}
              disabled={isSavingAssignment}
              accessibilityRole="button">
              {isSavingAssignment ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveButtonText}>
                  {assignmentMode === 'approve' ? 'Verifikasi & Terima' : 'Simpan'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
    <Modal
      visible={removalResident !== null}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isProcessingRemoval) setRemovalResident(null);
      }}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>
            {removalResident?.verification_status === 'pending'
              ? 'Tolak Pendaftaran?'
              : 'Penghuni Keluar / Hapus Akun?'}
          </Text>
          {removalResident ? (
            <Text style={styles.modalDescription}>
              {removalResident.verification_status === 'pending'
                ? `Pendaftaran ${removalResident.full_name} akan ditolak dan akunnya dihapus.`
                : `Akun ${removalResident.full_name} akan dihapus permanen${removalResident.room && removalResident.floor ? ` dan Kamar ${removalResident.room} Lantai ${removalResident.floor} akan otomatis menjadi kosong.` : '.'}`}
            </Text>
          ) : null}
          {removalError ? <Text style={styles.error}>{removalError}</Text> : null}
          {removalResident && removalResident.verification_status !== 'pending' && removalResident.room && removalResident.floor ? (
            <TouchableOpacity
              style={styles.vacateOnlyButton}
              onPress={() => void handleVacateRoomOnly()}
              disabled={isProcessingRemoval}
              accessibilityRole="button">
              <Text style={styles.vacateOnlyText}>Kosongkan Kamar Saja (Simpan Akun)</Text>
            </TouchableOpacity>
          ) : null}
          <View style={styles.modalActions}>
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => setRemovalResident(null)}
              disabled={isProcessingRemoval}
              accessibilityRole="button">
              <Text style={styles.cancelText}>Batal</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.dangerButton}
              onPress={() => void handleDeleteAccount()}
              disabled={isProcessingRemoval}
              accessibilityRole="button">
              {isProcessingRemoval ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveButtonText}>
                  {removalResident?.verification_status === 'pending' ? 'Tolak & Hapus' : 'Hapus Akun'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
    <View style={styles.nav}>
      <TouchableOpacity style={styles.navItem} onPress={() => router.push('/owner-home')}><Home size={19} color="#64748B"/><Text style={styles.navText}>Beranda</Text></TouchableOpacity>
      <TouchableOpacity style={styles.navItem} onPress={() => router.push('/owner-forum')}>
        <View style={{ position: 'relative' }}>
          <MessageSquare size={19} color="#64748B"/>
          <BlueBadge count={unreadChatCount} />
        </View>
        <Text style={styles.navText}>Pesan</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.navItem} onPress={() => router.push('/owner-profile')}><User size={19} color="#64748B"/><Text style={styles.navText}>Profil</Text></TouchableOpacity>
    </View>
  </SafeAreaView>;
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return fallback;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 78, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1 },
  heading: { fontSize: 20, fontWeight: '800', color: '#0F172A' },
  sub: { fontSize: 12, lineHeight: 18, color: '#64748B' },
  propertySubtitle: { fontSize: 14, lineHeight: 20, color: '#475569' },
  content: { padding: 16, gap: 10, paddingBottom: 28 },
  searchBox: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12 },
  searchInput: { flex: 1, minWidth: 0, color: '#0F172A', fontSize: 13, paddingVertical: 8 },
  roomStats: { flexDirection: 'row', gap: 9 },
  roomStatCard: { flex: 1, minHeight: 82, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 6, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 14 },
  totalRoomCard: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
  roomStatLabel: { color: '#334155', fontSize: 12, textAlign: 'center' },
  roomStatCount: { color: '#0F172A', fontSize: 23, fontWeight: '800' },
  sectionTitle: { marginTop: 6, fontSize: 14, fontWeight: '800', color: '#0F172A' },
  residentCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14 },
  residentInfo: { flex: 1, gap: 5 },
  vacantSummaryCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0' },
  vacantSummaryText: { fontSize: 12, fontWeight: '700', color: '#065F46' },
  vacantSummaryCount: { fontSize: 13, fontWeight: '800', color: '#047857' },
  pendingSection: { gap: 8, marginTop: 4 },
  pendingSectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pendingSectionTitle: { fontSize: 14, fontWeight: '800', color: '#92400E' },
  pendingCard: { padding: 14, gap: 12, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', borderRadius: 14 },
  pendingHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  pendingIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#FEF3C7' },
  pendingRoomText: { fontSize: 12, fontWeight: '700', color: '#B45309' },
  pendingActions: { flexDirection: 'row', gap: 8 },
  rejectButton: { flex: 1, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 10, backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#FECACA' },
  rejectButtonText: { fontSize: 12, fontWeight: '800', color: '#B91C1C' },
  approveButton: { flex: 2, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 10, backgroundColor: '#16A34A' },
  approveButtonText: { fontSize: 12, fontWeight: '800', color: '#FFFFFF' },
  cardActionColumn: { gap: 8, alignItems: 'center' },
  editResidentButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: '#EFF6FF' },
  deleteResidentButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: '#FEF2F2' },
  vacateOnlyButton: { minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', paddingHorizontal: 12 },
  vacateOnlyText: { color: '#B45309', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  dangerButton: { minHeight: 44, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#DC2626' },
  residentDetail: { flexShrink: 1, color: '#64748B', fontSize: 12, lineHeight: 17 },
  residentContact: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  roomIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#EFF6FF' },
  roomName: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  empty: { minHeight: 200, padding: 20, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  error: { fontSize: 13, color: '#B91C1C', textAlign: 'center' },
  retry: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: 10, backgroundColor: '#2563EB' },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  modalOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(15, 23, 42, 0.55)' },
  modalCard: { width: '100%', maxWidth: 400, gap: 12, padding: 20, borderRadius: 18, backgroundColor: '#FFFFFF' },
  modalTitle: { color: '#0F172A', fontSize: 18, fontWeight: '800' },
  modalDescription: { color: '#64748B', fontSize: 13 },
  fieldLabel: { color: '#334155', fontSize: 13, fontWeight: '700' },
  formInput: { minHeight: 46, paddingHorizontal: 12, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, color: '#0F172A', fontSize: 14 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelButton: { minHeight: 44, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#F1F5F9' },
  cancelText: { color: '#334155', fontSize: 13, fontWeight: '800' },
  saveButton: { minHeight: 44, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#2563EB' },
  saveButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  nav: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 10, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderColor: '#E2E8F0' },
  navItem: { alignItems: 'center', gap: 3, padding: 4 },
  navText: { fontSize: 10, color: '#64748B' },
});
