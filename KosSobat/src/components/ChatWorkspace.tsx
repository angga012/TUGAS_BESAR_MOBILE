import { router, useFocusEffect } from 'expo-router';
import { ArrowLeft, Home, MessageSquare, Send, User, Users } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput, TouchableOpacity } from './typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { markChatAsSeen } from '../services/chatBadge';
import { getSupabase } from '../services/supabase';
import { getConfiguredOwnerEmail, isAllowedOwnerEmail, isMissingVerificationColumnError } from '../services/supabaseAuth';
import { formatLocalizedDate, useLanguage } from '../services/localization';

type Role = 'penghuni' | 'pemilik';
type ChatMode = 'grup' | 'personal';

interface ChatMember {
  id: string;
  full_name: string;
  role: Role;
  room: string | null;
  verification_status?: string | null;
}

interface ChatMessage {
  id: string;
  sender_id: string;
  recipient_id: string | null;
  content: string;
  created_at: string;
}

export function ChatWorkspace({ role }: { role: Role }) {
  const { language } = useLanguage();
  const [mode, setMode] = useState<ChatMode>(role === 'pemilik' ? 'personal' : 'grup');
  const [userId, setUserId] = useState<string | null>(null);
  const [myName, setMyName] = useState('');
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [contacts, setContacts] = useState<ChatMember[]>([]);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const newestIncomingMessageId = useRef<string | null>(null);

  const supabase = useMemo(() => getSupabase(), []);
  const contactRole: Role = role === 'penghuni' ? 'pemilik' : 'penghuni';
  const selectedContact = contacts.find((contact) => contact.id === selectedContactId) ?? null;
  const memberById = useMemo(
    () => new Map(members.map((member) => [member.id, member])),
    [members],
  );

  useEffect(() => {
    let isActive = true;

    const loadMembers = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!authData.user) throw new Error('Silakan masuk untuk membuka percakapan.');

        const loadContacts = async () => {
          const result = await supabase
            .from('users')
            .select('id, full_name, role, room, verification_status')
            .neq('id', authData.user.id)
            .order('full_name');
          if (result.error && isMissingVerificationColumnError(result.error)) {
            return supabase
              .from('users')
              .select('id, full_name, role, room')
              .neq('id', authData.user.id)
              .order('full_name');
          }
          return result;
        };

        const [myProfileResult, contactsResult] = await Promise.all([
          supabase.from('users').select('id, full_name, role, room').eq('id', authData.user.id).single(),
          loadContacts(),
        ]);

        if (myProfileResult.error) throw myProfileResult.error;
        if (contactsResult.error) throw contactsResult.error;
        if (!myProfileResult.data || myProfileResult.data.role !== role) {
          throw new Error('Data profil atau peran akun tidak cocok. Keluar lalu masuk kembali.');
        }
        if (role === 'pemilik' && !isAllowedOwnerEmail(authData.user.email)) {
          await supabase.auth.signOut();
          throw new Error('Akses ditolak. Hanya 1 akun pemilik utama yang diizinkan.');
        }

        let latestSenderId: string | null = null;
        if (role === 'pemilik') {
          const { data: latestMessage, error: latestMessageError } = await supabase
            .from('chat_messages')
            .select('id, sender_id')
            .eq('recipient_id', authData.user.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (latestMessageError) throw latestMessageError;
          latestSenderId = latestMessage?.sender_id ?? null;
          newestIncomingMessageId.current = latestMessage?.id ?? null;
        }

        if (!isActive) return;
        setUserId(authData.user.id);
        setMyName(myProfileResult.data.full_name);
        const availableMembers = ((contactsResult.data ?? []) as ChatMember[]).filter(
          (member) =>
            member.role !== 'penghuni' ||
            !member.verification_status ||
            member.verification_status === 'approved',
        );
        const configuredOwnerEmail = getConfiguredOwnerEmail();
        const roleContacts = availableMembers.filter((member) => member.role === contactRole);
        const availableContacts = contactRole === 'pemilik' && roleContacts.length > 1 && !configuredOwnerEmail
          ? roleContacts.slice(0, 1)
          : roleContacts;
        setMembers(availableMembers);
        setContacts(availableContacts);
        const defaultContactId = latestSenderId && availableContacts.some((contact) => contact.id === latestSenderId)
          ? latestSenderId
          : availableContacts[0]?.id ?? null;
        setSelectedContactId((current) =>
          current && availableContacts.some((contact) => contact.id === current)
            ? current
            : defaultContactId,
        );
      } catch (loadError) {
        if (isActive) setError(loadError instanceof Error ? loadError.message : 'Gagal memuat percakapan.');
      } finally {
        if (isActive) setIsLoading(false);
      }
    };

    void loadMembers();
    return () => {
      isActive = false;
    };
  }, [contactRole, role, supabase]);

  const loadMessages = useCallback(async (showSpinner = false) => {
    if (!userId || (mode === 'personal' && !selectedContactId)) {
      setMessages([]);
      return;
    }

    if (showSpinner) setIsLoading(true);
    try {
      const selectedColumns = 'id, sender_id, recipient_id, content, created_at';
      if (mode === 'grup') {
        const { data, error: queryError } = await supabase
          .from('chat_messages')
          .select(selectedColumns)
          .is('recipient_id', null)
          .order('created_at', { ascending: false })
          .limit(200);
        if (queryError) throw queryError;
        setMessages(((data ?? []) as ChatMessage[]).reverse());
      } else {
        const contactId = selectedContactId;
        if (!contactId) {
          setMessages([]);
          return;
        }
        const [sentResult, receivedResult] = await Promise.all([
          supabase.from('chat_messages').select(selectedColumns)
            .eq('sender_id', userId).eq('recipient_id', contactId)
            .order('created_at', { ascending: false }).limit(200),
          supabase.from('chat_messages').select(selectedColumns)
            .eq('sender_id', contactId).eq('recipient_id', userId)
            .order('created_at', { ascending: false }).limit(200),
        ]);
        if (sentResult.error) throw sentResult.error;
        if (receivedResult.error) throw receivedResult.error;
        const conversation = [
          ...((sentResult.data ?? []) as ChatMessage[]),
          ...((receivedResult.data ?? []) as ChatMessage[]),
        ]
          .sort((first, second) => Date.parse(first.created_at) - Date.parse(second.created_at))
          .slice(-200);
        setMessages(conversation);
      }
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Gagal memuat pesan.');
    } finally {
      if (showSpinner) setIsLoading(false);
    }
  }, [mode, selectedContactId, supabase, userId]);

  useEffect(() => {
    void loadMessages(true);
  }, [loadMessages]);

  const loadLatestIncomingMessage = useCallback(async () => {
    if (role !== 'pemilik' || !userId) return;
    try {
      const { data: latestMessage, error: queryError } = await supabase
        .from('chat_messages')
        .select('id, sender_id')
        .eq('recipient_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (queryError) throw queryError;
      if (!latestMessage || newestIncomingMessageId.current === latestMessage.id) return;

      newestIncomingMessageId.current = latestMessage.id;
      if (contacts.some((contact) => contact.id === latestMessage.sender_id)) {
        setSelectedContactId(latestMessage.sender_id);
        setMode('personal');
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Pesan masuk gagal dimuat.');
    }
  }, [contacts, role, supabase, userId]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`chat-messages-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_messages' }, () => {
        void loadLatestIncomingMessage();
        void loadMessages();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadLatestIncomingMessage, loadMessages, supabase, userId]);

  // Polling keeps conversations updated when the table is not yet added to
  // Supabase Realtime publication (or a realtime subscription drops).
  useEffect(() => {
    if (!userId) return;
    const timer = setInterval(() => {
      void loadLatestIncomingMessage();
      void loadMessages();
    }, 5000);
    return () => clearInterval(timer);
  }, [loadLatestIncomingMessage, loadMessages, userId]);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      const latestTimestamp = messages.reduce(
        (max, item) => Math.max(max, Date.parse(item.created_at) || 0),
        0,
      );
      void markChatAsSeen(userId, latestTimestamp);
    }, [messages, userId]),
  );

  useEffect(() => {
    if (messages.length > 0) scrollRef.current?.scrollToEnd({ animated: true });
  }, [messages]);

  const sendMessage = async () => {
    const content = draft.trim();
    if (!content || !userId || isSending) return;
    if (mode === 'personal' && !selectedContactId) {
      setError(`Belum ada akun ${contactRole === 'pemilik' ? 'pemilik' : 'penghuni'} yang tersedia untuk diajak bertukar pesan.`);
      return;
    }

    setIsSending(true);
    setError(null);
    try {
      const { error: insertError } = await supabase.from('chat_messages').insert({
        sender_id: userId,
        recipient_id: mode === 'grup' ? null : selectedContactId,
        content,
      });
      if (insertError) throw insertError;
      setDraft('');
      await loadMessages();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Pesan gagal dikirim.');
    } finally {
      setIsSending(false);
    }
  };

  const formatTime = (value: string) =>
    formatLocalizedDate(value, language, { hour: '2-digit', minute: '2-digit' });

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.replace(role === 'pemilik' ? '/owner-home' : '/home')} accessibilityRole="button" accessibilityLabel="Kembali">
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>{myName || 'KOS SOBAT'}</Text>
          <Text style={styles.title}>{role === 'pemilik' ? 'Forum Pengelola' : 'Pesan & Forum'}</Text>
        </View>
      </View>

      <View style={styles.tabs}>
        {(['grup', 'personal'] as const).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tab, mode === tab && styles.activeTab]}
            onPress={() => setMode(tab)}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === tab }}>
            {tab === 'grup' ? (
              <Users size={16} color={mode === tab ? '#2563EB' : '#64748B'} />
            ) : (
              <MessageSquare size={16} color={mode === tab ? '#2563EB' : '#64748B'} />
            )}
            <Text style={[styles.tabText, mode === tab && styles.activeTabText]}>
              {tab === 'grup' ? 'Grup penghuni & pemilik' : role === 'pemilik' ? 'Pesan penghuni' : 'Pesan pemilik'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {mode === 'personal' && (
        <View style={styles.contactSection}>
          <Text style={styles.sectionLabel}>Pilih {contactRole === 'pemilik' ? 'pemilik kos' : 'penghuni'}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.contacts}>
            {contacts.map((contact) => (
              <TouchableOpacity
                key={contact.id}
                style={[styles.contactChip, selectedContactId === contact.id && styles.selectedContactChip]}
                onPress={() => setSelectedContactId(contact.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedContactId === contact.id }}>
                <Text style={[styles.contactName, selectedContactId === contact.id && styles.selectedContactName]}>
                  {contact.full_name}{contact.room ? ` · ${contact.room}` : ''}
                </Text>
              </TouchableOpacity>
            ))}
            {contacts.length === 0 && <Text style={styles.emptyContact}>Belum ada akun {contactRole} yang tersedia.</Text>}
          </ScrollView>
        </View>
      )}

      {mode === 'grup' && (
        <View style={styles.groupNotice}>
          <View style={styles.groupIcon}><Users size={18} color="#2563EB" /></View>
          <View style={styles.groupNoticeCopy}>
            <Text style={styles.groupNoticeTitle}>Ruang bersama</Text>
            <Text style={styles.groupNoticeText}>Berbagi pesan dengan penghuni dan pemilik kos.</Text>
          </View>
        </View>
      )}

      {mode === 'personal' && selectedContact && (
        <View style={styles.directTitle}>
          <View style={styles.contactAvatar}>
            <Text style={styles.contactInitial}>{selectedContact.full_name.trim().charAt(0).toUpperCase()}</Text>
          </View>
          <View style={styles.directCopy}>
            <Text style={styles.directName}>{selectedContact.full_name}</Text>
            <Text style={styles.directSubtitle}>{selectedContact.room ? `Kamar ${selectedContact.room}` : 'Percakapan pribadi'}</Text>
          </View>
        </View>
      )}

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.chatArea}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.messages}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          {isLoading ? (
            <ActivityIndicator color="#2563EB" />
          ) : messages.length === 0 ? (
            <View style={styles.emptyState}>
              <Users size={28} color="#94A3B8" />
              <Text style={styles.emptyTitle}>Belum ada pesan</Text>
              <Text style={styles.emptyText}>Pesan yang dikirim akan muncul di percakapan ini.</Text>
            </View>
          ) : messages.map((message) => {
            const isMine = message.sender_id === userId;
            const sender = memberById.get(message.sender_id);
            const senderName = isMine ? 'Anda' : sender?.full_name ?? 'Pengguna';
            return (
              <View key={message.id} style={[styles.messageRow, isMine && styles.mineRow]}>
                <View style={[styles.bubble, isMine ? styles.myBubble : styles.otherBubble]}>
                  {!isMine && mode === 'grup' && (
                    <Text style={styles.senderName}>{senderName}{sender ? ` · ${sender.role === 'pemilik' ? 'Pemilik' : 'Penghuni'}` : ''}</Text>
                  )}
                  <Text style={[styles.messageText, isMine && styles.myMessageText]}>{message.content}</Text>
                  <Text style={[styles.time, isMine && styles.myTime]}>{formatTime(message.created_at)}</Text>
                </View>
              </View>
            );
          })}
        </ScrollView>

        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            underlineColorAndroid="transparent"
            placeholder={mode === 'grup' ? 'Tulis pesan untuk penghuni dan pemilik...' : 'Tulis pesan...'}
            placeholderTextColor="#94A3B8"
            value={draft}
            onChangeText={setDraft}
            multiline
            returnKeyType="send"
            submitBehavior="submit"
            enterKeyHint="send"
            onSubmitEditing={() => void sendMessage()}
            onKeyPress={(event) => {
              const nativeEvent = event.nativeEvent as { key?: string; shiftKey?: boolean };
              if (nativeEvent.key === 'Enter' && !nativeEvent.shiftKey) {
                event.preventDefault?.();
                void sendMessage();
              }
            }}
            maxLength={4000}
          />
          <TouchableOpacity
            style={[styles.sendButton, (!draft.trim() || isSending) && styles.disabledButton]}
            onPress={sendMessage}
            disabled={!draft.trim() || isSending}
            accessibilityRole="button"
            accessibilityLabel="Kirim pesan">
            {isSending ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Send size={18} color="#FFFFFF" />}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <View style={styles.bottomNav}>
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => router.replace(role === 'pemilik' ? '/owner-home' : '/home')}
          accessibilityRole="button"
          accessibilityLabel="Beranda">
          <Home size={21} color="#64748B" />
          <Text style={styles.navLabel}>Beranda</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} accessibilityRole="button" accessibilityLabel="Pesan aktif">
          <MessageSquare size={21} color="#2563EB" />
          <Text style={[styles.navLabel, styles.navLabelActive]}>Pesan</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => router.replace(role === 'pemilik' ? '/owner-profile' : '/profile')}
          accessibilityRole="button"
          accessibilityLabel="Profil">
          <User size={21} color="#64748B" />
          <Text style={styles.navLabel}>Profil</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  backButton: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
  headerText: { flex: 1 },
  eyebrow: { color: '#64748B', fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  title: { marginTop: 2, color: '#0F172A', fontSize: 19, fontWeight: '800' },
  tabs: { flexDirection: 'row', gap: 8, marginHorizontal: 14, marginTop: 14, marginBottom: 12, padding: 4, borderRadius: 14, backgroundColor: '#E9EEF5' },
  tab: { flex: 1, minHeight: 44, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingHorizontal: 6, paddingVertical: 8, borderRadius: 11 },
  activeTab: { backgroundColor: '#FFFFFF', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 3, elevation: 1 },
  tabText: { color: '#64748B', fontSize: 11, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  activeTabText: { color: '#1D4ED8' },
  contactSection: { marginHorizontal: 14, marginBottom: 12, paddingTop: 2 },
  sectionLabel: { marginBottom: 8, color: '#64748B', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  contacts: { gap: 8, paddingBottom: 2 },
  contactChip: { paddingVertical: 9, paddingHorizontal: 13, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1' },
  selectedContactChip: { backgroundColor: '#EFF6FF', borderColor: '#2563EB' },
  contactName: { color: '#475569', fontSize: 12, fontWeight: '600' },
  selectedContactName: { color: '#1D4ED8' },
  emptyContact: { color: '#64748B', fontSize: 12, paddingVertical: 8 },
  groupNotice: { flexDirection: 'row', alignItems: 'center', gap: 11, marginHorizontal: 14, marginBottom: 12, padding: 12, borderRadius: 14, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#DBEAFE' },
  groupIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#DBEAFE' },
  groupNoticeCopy: { flex: 1, gap: 2 },
  groupNoticeTitle: { color: '#1E3A8A', fontSize: 13, fontWeight: '800' },
  groupNoticeText: { color: '#1E40AF', fontSize: 11, lineHeight: 16 },
  directTitle: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 14, marginBottom: 12, padding: 10, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  contactAvatar: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: '#DBEAFE' },
  contactInitial: { color: '#1D4ED8', fontSize: 16, fontWeight: '800' },
  directCopy: { flex: 1, gap: 2 },
  directName: { color: '#0F172A', fontSize: 13, fontWeight: '800' },
  directSubtitle: { color: '#64748B', fontSize: 11 },
  chatArea: { flex: 1, marginHorizontal: 12, marginBottom: 10, overflow: 'hidden', borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  messages: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 12, paddingVertical: 14, gap: 10 },
  messageRow: { flexDirection: 'row', justifyContent: 'flex-start' },
  mineRow: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '86%', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 16 },
  otherBubble: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderTopLeftRadius: 4 },
  myBubble: { backgroundColor: '#2563EB', borderTopRightRadius: 4 },
  senderName: { marginBottom: 4, color: '#1D4ED8', fontSize: 11, fontWeight: '800' },
  messageText: { color: '#0F172A', fontSize: 14, lineHeight: 20 },
  myMessageText: { color: '#FFFFFF' },
  time: { alignSelf: 'flex-end', marginTop: 5, color: '#94A3B8', fontSize: 10 },
  myTime: { color: '#DBEAFE' },
  emptyState: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  emptyTitle: { color: '#334155', fontSize: 15, fontWeight: '700' },
  emptyText: { color: '#64748B', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  error: { marginHorizontal: 12, marginBottom: 8, padding: 10, borderRadius: 10, color: '#B91C1C', backgroundColor: '#FEF2F2', fontSize: 12 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  input: { flex: 1, maxHeight: 110, minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16, backgroundColor: '#F8FAFC', color: '#0F172A', fontSize: 14 },
  sendButton: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2563EB' },
  disabledButton: { opacity: 0.5 },
  bottomNav: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 10, paddingBottom: 20, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  navItem: { minWidth: 64, alignItems: 'center', justifyContent: 'center', gap: 3 },
  navLabel: { color: '#64748B', fontSize: 11, fontWeight: '600' },
  navLabelActive: { color: '#2563EB', fontWeight: '800' },
});
