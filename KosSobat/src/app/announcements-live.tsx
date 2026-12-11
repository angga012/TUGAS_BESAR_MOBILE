import { router } from 'expo-router';
import { ArrowLeft, Bell, CalendarDays, Info, Megaphone, Plus, RefreshCw, Send, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { Text, TextInput, TouchableOpacity } from '../components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';
import { isAllowedOwnerEmail } from '../services/supabaseAuth';
import { formatLocalizedDate, useLanguage, useLocalizedAlert } from '../services/localization';

type Announcement = {
  id: string;
  category: 'penting' | 'agenda' | 'info';
  title: string;
  content: string;
  published_at: string;
  manager_note: string | null;
  property_id: string | null;
  created_by: string | null;
};

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object'
    && error !== null
    && 'message' in error
    && typeof error.message === 'string'
  ) {
    return error.message;
  }
  return fallback;
}

export default function AnnouncementsScreen() {
  const { language } = useLanguage();
  const showAlert = useLocalizedAlert();
  const [items, setItems] = useState<Announcement[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [canPublish, setCanPublish] = useState(false);
  const [publisherPropertyId, setPublisherPropertyId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createVisible, setCreateVisible] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementContent, setAnnouncementContent] = useState('');
  const [announcementCategory, setAnnouncementCategory] = useState<Announcement['category']>('info');
  const [deletingAnnouncementId, setDeletingAnnouncementId] = useState<string | null>(null);
  const [announcementPendingDelete, setAnnouncementPendingDelete] = useState<Announcement | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadAnnouncements = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('Silakan masuk kembali untuk melihat pengumuman.');
      setCurrentUserId(authData.user.id);

      const { data: profile, error: profileError } = await supabase
        .from('users')
        .select('role, property_id')
        .eq('id', authData.user.id)
        .maybeSingle();
      if (profileError) throw profileError;

      const ownerRole = profile?.role === 'pemilik';
      if (ownerRole && !isAllowedOwnerEmail(authData.user.email)) {
        await supabase.auth.signOut();
        throw new Error('Akses ditolak. Hanya 1 akun pemilik utama yang diizinkan.');
      }
      setIsOwner(ownerRole);

      let propertyId = profile?.property_id ?? null;
      if (ownerRole && !propertyId) {
        const { data: property, error: propertyError } = await supabase
          .from('properties')
          .select('id')
          .eq('owner_id', authData.user.id)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (propertyError) throw propertyError;
        propertyId = property?.id ?? null;
      }
      const residentRole = profile?.role === 'penghuni';
      setCanPublish(ownerRole || (residentRole && Boolean(propertyId)));
      setPublisherPropertyId(ownerRole || residentRole ? propertyId : null);

      let announcementQuery = supabase
        .from('announcements')
        .select('id, category, title, content, published_at, manager_note, property_id, created_by')
        .order('published_at', { ascending: false });

      if (propertyId) {
        announcementQuery = announcementQuery.or('property_id.is.null,property_id.eq.' + propertyId);
      } else {
        announcementQuery = announcementQuery.is('property_id', null);
      }

      const { data, error: queryError } = await announcementQuery;
      if (queryError) throw queryError;
      setItems((data ?? []) as Announcement[]);
    } catch (loadError) {
      setError(getErrorMessage(loadError, 'Pengumuman gagal dimuat.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnnouncements();
  }, [loadAnnouncements]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(isOwner ? '/owner-home' : '/home'));
  const publishAnnouncement = async () => {
    const cleanTitle = announcementTitle.trim();
    const cleanContent = announcementContent.trim();
    if (!cleanTitle || !cleanContent) {
      showAlert('Data belum lengkap', 'Isi judul dan isi pengumuman terlebih dahulu.');
      return;
    }
    if (!publisherPropertyId) {
      showAlert('Properti belum tersedia', 'Akun Anda belum terhubung dengan properti kos.');
      return;
    }

    setIsPublishing(true);
    try {
      const { error: insertError } = await getSupabase()
        .from('announcements')
        .insert({
          property_id: publisherPropertyId,
          category: announcementCategory,
          title: cleanTitle,
          content: cleanContent,
        });
      if (insertError) throw insertError;

      setCreateVisible(false);
      setAnnouncementTitle('');
      setAnnouncementContent('');
      setAnnouncementCategory('info');
      await loadAnnouncements();
      showAlert('Pengumuman diterbitkan', 'Pengumuman berhasil dikirim kepada penghuni kos.');
    } catch (publishError) {
      showAlert(
        'Pengumuman gagal diterbitkan',
        getErrorMessage(publishError, 'Silakan coba lagi.'),
      );
    } finally {
      setIsPublishing(false);
    }
  };

  const canDeleteAnnouncement = (item: Announcement) =>
    Boolean(
      item.property_id
      && item.property_id === publisherPropertyId
      && (isOwner || item.created_by === currentUserId),
    );

  const removeAnnouncement = async (item: Announcement) => {
    if (deletingAnnouncementId) return;

    setDeletingAnnouncementId(item.id);
    try {
      const { data, error: deleteError } = await getSupabase()
        .from('announcements')
        .delete()
        .eq('id', item.id)
        .select('id');
      if (deleteError) throw deleteError;
      if (!data?.some((deleted) => deleted.id === item.id)) {
        throw new Error('Pengumuman tidak ditemukan atau Anda tidak memiliki izin untuk menghapusnya.');
      }

      setItems((currentItems) => currentItems.filter((announcement) => announcement.id !== item.id));
      setAnnouncementPendingDelete(null);
    } catch (deleteError) {
      setDeleteError(getErrorMessage(deleteError, 'Silakan coba lagi.'));
    } finally {
      setDeletingAnnouncementId(null);
    }
  };

  const confirmRemoveAnnouncement = (item: Announcement) => {
    setDeleteError(null);
    setAnnouncementPendingDelete(item);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <Modal
        visible={createVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCreateVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Buat Pengumuman</Text>
            <Text style={styles.fieldLabel}>Kategori</Text>
            <View style={styles.categoryOptions}>
              {(['info', 'agenda', 'penting'] as const).map((category) => {
                const active = announcementCategory === category;
                const label = category === 'info' ? 'INFO' : category === 'agenda' ? 'AGENDA' : 'PENTING';
                return (
                  <TouchableOpacity
                    key={category}
                    style={[styles.categoryOption, active && styles.categoryOptionActive]}
                    onPress={() => setAnnouncementCategory(category)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}>
                    <Text style={[styles.categoryOptionText, active && styles.categoryOptionTextActive]}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.fieldLabel}>Judul</Text>
            <TextInput
              underlineColorAndroid="transparent"
              style={styles.formInput}
              value={announcementTitle}
              onChangeText={setAnnouncementTitle}
              placeholder="Contoh: Pengajian malam ini"
              placeholderTextColor="#94A3B8"
              maxLength={120}
            />
            <Text style={styles.fieldLabel}>Isi Pengumuman</Text>
            <TextInput
              underlineColorAndroid="transparent"
              style={[styles.formInput, styles.formTextarea]}
              value={announcementContent}
              onChangeText={setAnnouncementContent}
              placeholder="Tulis informasi untuk penghuni kos..."
              placeholderTextColor="#94A3B8"
              multiline
              maxLength={3000}
              textAlignVertical="top"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setCreateVisible(false)}
                disabled={isPublishing}
                accessibilityRole="button">
                <Text style={styles.cancelText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.publishButton}
                onPress={() => void publishAnnouncement()}
                disabled={isPublishing}
                accessibilityRole="button">
                {isPublishing ? <ActivityIndicator color="#FFFFFF" /> : <><Send size={15} color="#FFFFFF" /><Text style={styles.publishText}>Terbitkan</Text></>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={announcementPendingDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deletingAnnouncementId) setAnnouncementPendingDelete(null);
        }}>
        <View style={styles.modalBackdrop}>
          <View style={styles.deleteModalCard}>
            <Text style={styles.modalTitle}>Hapus pengumuman?</Text>
            <Text style={styles.deletePrompt}>Pengumuman ini akan dihapus permanen.</Text>
            {deleteError ? <Text style={styles.deleteError}>{deleteError}</Text> : null}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setAnnouncementPendingDelete(null)}
                disabled={deletingAnnouncementId !== null}
                accessibilityRole="button">
                <Text style={styles.cancelText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteConfirmButton}
                onPress={() => {
                  if (announcementPendingDelete) void removeAnnouncement(announcementPendingDelete);
                }}
                disabled={deletingAnnouncementId !== null}
                accessibilityRole="button">
                {deletingAnnouncementId === announcementPendingDelete?.id
                  ? <ActivityIndicator size="small" color="#FFFFFF" />
                  : <Trash2 size={16} color="#FFFFFF" />}
                <Text style={styles.deleteConfirmText}>Hapus</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconButton} onPress={back} accessibilityRole="button" accessibilityLabel="Kembali">
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Pengumuman</Text>
          <Text style={styles.headerSubtitle}>Pengumuman dari pengelola dan penghuni kos</Text>
        </View>
        <TouchableOpacity style={styles.iconButton} onPress={() => void loadAnnouncements()} accessibilityRole="button" accessibilityLabel="Muat ulang">
          <RefreshCw size={18} color="#2563EB" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={[styles.content, canPublish && styles.contentWithButton]}>
        {isLoading ? (
          <View style={styles.emptyState}>
            <ActivityIndicator size="large" color="#2563EB" />
            <Text style={styles.muted}>Memuat pengumuman...</Text>
          </View>
        ) : error ? (
          <View style={styles.emptyState}>
            <Info size={26} color="#DC2626" />
            <Text style={styles.emptyTitle}>Pengumuman tidak dapat dimuat</Text>
            <Text style={styles.muted}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => void loadAnnouncements()}>
              <Text style={styles.retryText}>Coba lagi</Text>
            </TouchableOpacity>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.emptyState}>
            <Bell size={28} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Belum ada pengumuman</Text>
            <Text style={styles.muted}>Pengumuman dari pengelola dan penghuni kos akan muncul di sini.</Text>
          </View>
        ) : (
          items.map((item) => (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardHeading}>
                <View style={[styles.categoryIcon, item.category === 'penting' && styles.importantIcon]}>
                  {item.category === 'agenda' ? (
                    <CalendarDays size={17} color="#2563EB" />
                  ) : (
                    <Megaphone size={17} color={item.category === 'penting' ? '#B91C1C' : '#2563EB'} />
                  )}
                </View>
                <View style={styles.cardHeadingText}>
                  <Text style={styles.category}>
                    {item.category === 'penting' ? 'PENTING' : item.category === 'agenda' ? 'AGENDA' : 'INFO'}
                  </Text>
                  <Text style={styles.date}>
                    {formatLocalizedDate(item.published_at, language, { dateStyle: 'medium', timeStyle: 'short' })}
                  </Text>
                </View>
                {canDeleteAnnouncement(item) ? (
                  <TouchableOpacity
                    style={styles.deleteButton}
                    onPress={() => confirmRemoveAnnouncement(item)}
                    disabled={deletingAnnouncementId !== null}
                    accessibilityRole="button"
                    accessibilityLabel="Hapus pengumuman"
                    accessibilityHint="Menghapus pengumuman ini">
                    {deletingAnnouncementId === item.id
                      ? <ActivityIndicator size="small" color="#DC2626" />
                      : <Trash2 size={17} color="#DC2626" />}
                  </TouchableOpacity>
                ) : null}
              </View>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.body}>{item.content}</Text>
              {item.manager_note ? <Text style={styles.note}>Catatan pengelola: {item.manager_note}</Text> : null}
            </View>
          ))
        )}
      </ScrollView>
      {canPublish && !isLoading && !error ? (
        <TouchableOpacity
          style={styles.createButton}
          onPress={() => setCreateVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Buat Pengumuman">
          <Plus size={21} color="#FFFFFF" />
          <Text style={styles.createButtonText}>Buat Pengumuman</Text>
        </TouchableOpacity>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 72, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  iconButton: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  headerTitleWrap: { flex: 1 },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  headerSubtitle: { marginTop: 3, fontSize: 11, color: '#64748B' },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  contentWithButton: { paddingBottom: 112 },
  card: { padding: 16, gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  deleteButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#FEF2F2' },
  categoryIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' },
  importantIcon: { backgroundColor: '#FEF2F2' },
  cardHeadingText: { flex: 1, gap: 3 },
  category: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5, color: '#2563EB' },
  date: { fontSize: 11, color: '#64748B' },
  title: { fontSize: 15, lineHeight: 21, fontWeight: '800', color: '#0F172A' },
  body: { fontSize: 13, lineHeight: 20, color: '#475569' },
  note: { padding: 10, borderRadius: 10, backgroundColor: '#F8FAFC', fontSize: 12, lineHeight: 18, color: '#475569' },
  emptyState: { minHeight: 240, padding: 24, gap: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0' },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  muted: { fontSize: 12, lineHeight: 18, color: '#64748B', textAlign: 'center' },
  retryButton: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: '#2563EB' },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  createButton: { position: 'absolute', right: 20, bottom: 24, minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 22, borderRadius: 28, backgroundColor: '#1D4ED8', elevation: 5, shadowColor: '#0F172A', shadowOpacity: 0.22, shadowOffset: { width: 0, height: 4 }, shadowRadius: 8 },
  createButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', padding: 16, backgroundColor: 'rgba(15, 23, 42, 0.45)' },
  modalCard: { gap: 10, padding: 18, backgroundColor: '#FFFFFF', borderRadius: 20 },
  deleteModalCard: { gap: 12, padding: 20, backgroundColor: '#FFFFFF', borderRadius: 20 },
  deletePrompt: { color: '#475569', fontSize: 13, lineHeight: 20 },
  deleteError: { color: '#B91C1C', fontSize: 12, lineHeight: 18 },
  deleteConfirmButton: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 11, backgroundColor: '#DC2626' },
  deleteConfirmText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  modalTitle: { marginBottom: 3, color: '#0F172A', fontSize: 18, fontWeight: '800' },
  fieldLabel: { color: '#334155', fontSize: 13, fontWeight: '700' },
  categoryOptions: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  categoryOption: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, backgroundColor: '#FFFFFF' },
  categoryOptionActive: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  categoryOptionText: { color: '#475569', fontSize: 11, fontWeight: '800' },
  categoryOptionTextActive: { color: '#1D4ED8' },
  formInput: { minHeight: 46, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, color: '#0F172A', fontSize: 14 },
  formTextarea: { minHeight: 112 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelButton: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#F1F5F9' },
  cancelText: { color: '#334155', fontSize: 13, fontWeight: '800' },
  publishButton: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 11, backgroundColor: '#1D4ED8' },
  publishText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});
