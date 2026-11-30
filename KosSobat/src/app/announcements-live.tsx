import { router } from 'expo-router';
import { ArrowLeft, Bell, CalendarDays, Info, Megaphone, RefreshCw, Send } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';
import { notifyAppEvent } from '../services/notification';

type Announcement = {
  id: string;
  category: 'penting' | 'agenda' | 'info';
  title: string;
  content: string;
  published_at: string;
  manager_note: string | null;
  property_id: string | null;
};

export default function AnnouncementsScreen() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [canPublish, setCanPublish] = useState(false);
  const [category, setCategory] = useState<Announcement['category']>('info');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [publishError, setPublishError] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnnouncements = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      let announcementQuery = supabase.from('announcements').select('id, category, title, content, published_at, manager_note, property_id').order('published_at', { ascending: false });
      if (authData.user) {
        const { data: profile, error: profileError } = await supabase.from('users').select('role, property_id').eq('id', authData.user.id).maybeSingle();
        if (profileError) throw profileError;
        setCanPublish(profile?.role === 'pemilik');
        let propertyId = profile?.property_id ?? null;
        if (profile?.role === 'pemilik' && !propertyId) {
          const { data: property, error: propertyError } = await supabase.from('properties').select('id').eq('owner_id', authData.user.id).maybeSingle();
          if (propertyError) throw propertyError;
          propertyId = property?.id ?? null;
        }
        if (propertyId) announcementQuery = announcementQuery.or(`property_id.is.null,property_id.eq.${propertyId}`);
        else announcementQuery = announcementQuery.is('property_id', null);
      } else {
        setCanPublish(false);
        announcementQuery = announcementQuery.is('property_id', null);
      }
      const { data, error: queryError } = await announcementQuery;
      if (queryError) throw queryError;
      setItems((data ?? []) as Announcement[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Pengumuman gagal dimuat.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { loadAnnouncements(); }, [loadAnnouncements]);

  const publishAnnouncement = async () => {
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    if (!cleanTitle || !cleanContent) {
      setPublishError('Isi judul dan pesan pengumuman terlebih dahulu.');
      return;
    }
    setIsPublishing(true);
    setPublishError(null);
    try {
      const supabase = getSupabase();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error('Silakan masuk sebagai pemilik untuk menerbitkan pengumuman.');
      const { data: property, error: propertyError } = await supabase.from('properties').select('id').eq('owner_id', auth.user.id).single();
      if (propertyError) throw propertyError;
      const { data: createdAnnouncement, error: insertError } = await supabase.from('announcements').insert({
        category,
        title: cleanTitle,
        content: cleanContent,
        property_id: property.id,
      }).select('id').single();
      if (insertError) throw insertError;
      void notifyAppEvent('announcement_created', createdAnnouncement.id);
      setTitle('');
      setContent('');
      await loadAnnouncements();
    } catch (publishFailure) {
      setPublishError(publishFailure instanceof Error ? publishFailure.message : 'Pengumuman gagal diterbitkan.');
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconButton} onPress={() => router.canGoBack() ? router.back() : router.replace(canPublish ? "/owner-home" : "/home")} accessibilityLabel="Kembali">
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Notifikasi & Pengumuman</Text>
          <Text style={styles.headerSubtitle}>Pengumuman yang sama untuk pemilik dan penghuni</Text>
        </View>
        <TouchableOpacity style={styles.iconButton} onPress={loadAnnouncements} accessibilityLabel="Muat ulang">
          <RefreshCw size={18} color="#2563EB" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {canPublish && (
          <View style={styles.composerCard}>
            <Text style={styles.composerTitle}>Buat pengumuman untuk penghuni</Text>
            <View style={styles.categoryOptions}>
              {(['info', 'agenda', 'penting'] as const).map((item) => (
                <TouchableOpacity
                  key={item}
                  style={[styles.categoryOption, category === item && styles.categoryOptionActive]}
                  onPress={() => setCategory(item)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: category === item }}>
                  <Text style={[styles.categoryOptionText, category === item && styles.categoryOptionTextActive]}>
                    {item === 'info' ? 'Info' : item === 'agenda' ? 'Agenda' : 'Penting'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.composerInput}
              placeholder="Judul pengumuman"
              placeholderTextColor="#94A3B8"
              value={title}
              onChangeText={setTitle}
              maxLength={120}
            />
            <TextInput
              style={[styles.composerInput, styles.messageInput]}
              placeholder="Tulis informasi untuk penghuni..."
              placeholderTextColor="#94A3B8"
              value={content}
              onChangeText={setContent}
              multiline
              maxLength={4000}
            />
            {publishError ? <Text accessibilityRole="alert" style={styles.publishError}>{publishError}</Text> : null}
            <TouchableOpacity
              style={[styles.publishButton, isPublishing && styles.publishButtonDisabled]}
              onPress={publishAnnouncement}
              disabled={isPublishing}
              accessibilityRole="button"
              accessibilityLabel="Terbitkan pengumuman">
              {isPublishing ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Send size={16} color="#FFFFFF" />}
              <Text style={styles.publishButtonText}>{isPublishing ? 'Menerbitkan...' : 'Terbitkan'}</Text>
            </TouchableOpacity>
          </View>
        )}
        {isLoading ? (
          <View style={styles.emptyState}><ActivityIndicator size="large" color="#2563EB" /><Text style={styles.muted}>Memuat pengumuman…</Text></View>
        ) : error ? (
          <View style={styles.emptyState}>
            <Info size={26} color="#DC2626" />
            <Text style={styles.emptyTitle}>Pengumuman tidak dapat dimuat</Text>
            <Text style={styles.muted}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={loadAnnouncements}><Text style={styles.retryText}>Coba lagi</Text></TouchableOpacity>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.emptyState}>
            <Bell size={28} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Belum ada notifikasi</Text>
            <Text style={styles.muted}>Pengumuman dari pengelola akan muncul di sini setelah diterbitkan.</Text>
          </View>
        ) : items.map((item) => (
          <View key={item.id} style={styles.card}>
            <View style={styles.cardHeading}>
              <View style={[styles.categoryIcon, item.category === 'penting' && styles.importantIcon]}>
                {item.category === 'agenda' ? <CalendarDays size={17} color="#2563EB" /> : <Megaphone size={17} color={item.category === 'penting' ? '#B91C1C' : '#2563EB'} />}
              </View>
              <View style={styles.cardHeadingText}>
                <Text style={styles.category}>{item.category === 'penting' ? 'PENTING' : item.category === 'agenda' ? 'AGENDA' : 'INFO'}</Text>
                <Text style={styles.date}>{new Date(item.published_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</Text>
              </View>
            </View>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.body}>{item.content}</Text>
            {item.manager_note ? <Text style={styles.note}>Catatan pengelola: {item.manager_note}</Text> : null}
          </View>
        ))}
      </ScrollView>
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
  composerCard: { padding: 16, gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 16 },
  composerTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  categoryOptions: { flexDirection: 'row', gap: 8 },
  categoryOption: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18, backgroundColor: '#F1F5F9' },
  categoryOptionActive: { backgroundColor: '#DBEAFE' },
  categoryOptionText: { color: '#475569', fontSize: 12, fontWeight: '600' },
  categoryOptionTextActive: { color: '#1D4ED8', fontWeight: '800' },
  composerInput: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, color: '#0F172A', fontSize: 13 },
  messageInput: { minHeight: 84, textAlignVertical: 'top' },
  publishError: { color: '#B91C1C', fontSize: 12 },
  publishButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, backgroundColor: '#2563EB' },
  publishButtonDisabled: { opacity: 0.6 },
  publishButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  card: { padding: 16, gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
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
});
