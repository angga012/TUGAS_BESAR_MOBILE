import { router } from 'expo-router';
import { ArrowLeft, Home, MessageSquare, Send, User, Users } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSupabase } from '../services/supabase';

type Role = 'penghuni' | 'pemilik';
type ChatMode = 'grup' | 'personal';

interface ChatMember {
  id: string;
  full_name: string;
  role: Role;
  room: string | null;
}

interface ChatMessage {
  id: string;
  sender_id: string;
  recipient_id: string | null;
  content: string;
  created_at: string;
}

export function ChatWorkspace({ role }: { role: Role }) {
  const [mode, setMode] = useState<ChatMode>('grup');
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

  const supabase = useMemo(() => getSupabase(), []);
  const contactRole: Role = role === 'penghuni' ? 'pemilik' : 'penghuni';
  const selectedContact = contacts.find((contact) => contact.id === selectedContactId) ?? null;
  const memberNames = useMemo(
    () => new Map(members.map((member) => [member.id, member.full_name])),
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
        if (!authData.user) throw new Error('Silakan masuk untuk membuka chat.');

        const [myProfileResult, contactsResult] = await Promise.all([
          supabase.from('users').select('id, full_name, role, room').eq('id', authData.user.id).single(),
          supabase.from('users').select('id, full_name, role, room').neq('id', authData.user.id).order('full_name'),
        ]);

        if (myProfileResult.error) throw myProfileResult.error;
        if (contactsResult.error) throw contactsResult.error;
        if (!myProfileResult.data || myProfileResult.data.role !== role) {
          throw new Error('Data profil atau peran akun tidak cocok. Keluar lalu masuk kembali.');
        }

        if (!isActive) return;
        setUserId(authData.user.id);
        setMyName(myProfileResult.data.full_name);
        const availableMembers = (contactsResult.data ?? []) as ChatMember[];
        const availableContacts = availableMembers.filter((member) => member.role === contactRole);
        setMembers(availableMembers);
        setContacts(availableContacts);
        setSelectedContactId((current) =>
          current && availableContacts.some((contact) => contact.id === current)
            ? current
            : availableContacts[0]?.id ?? null,
        );
      } catch (loadError) {
        if (isActive) setError(loadError instanceof Error ? loadError.message : 'Gagal memuat data chat.');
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

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`chat-messages-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_messages' }, () => {
        void loadMessages();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadMessages, supabase, userId]);

  // Polling keeps conversations updated when the table is not yet added to
  // Supabase Realtime publication (or a realtime subscription drops).
  useEffect(() => {
    if (!userId) return;
    const timer = setInterval(() => {
      void loadMessages();
    }, 5000);
    return () => clearInterval(timer);
  }, [loadMessages, userId]);

  useEffect(() => {
    if (messages.length > 0) scrollRef.current?.scrollToEnd({ animated: true });
  }, [messages]);

  const sendMessage = async () => {
    const content = draft.trim();
    if (!content || !userId || isSending) return;
    if (mode === 'personal' && !selectedContactId) {
      setError(`Belum ada akun ${contactRole === 'pemilik' ? 'pemilik' : 'penghuni'} yang tersedia untuk diajak chat.`);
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
    new Date(value).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.canGoBack() ? router.back() : router.replace(role === "pemilik" ? "/owner-home" : "/home")} accessibilityRole="button" accessibilityLabel="Kembali">
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>{myName || 'KOS SOBAT'}</Text>
          <Text style={styles.title}>{role === 'pemilik' ? 'Forum Pengelola' : 'Chat & Forum'}</Text>
        </View>
      </View>

      <View style={styles.tabs}>
        {(['grup', 'personal'] as const).map((tab) => (
          <TouchableOpacity key={tab} style={[styles.tab, mode === tab && styles.activeTab]} onPress={() => setMode(tab)}>
            <Text style={[styles.tabText, mode === tab && styles.activeTabText]}>
              {tab === 'grup' ? 'Grup penghuni & pemilik' : role === 'pemilik' ? 'Chat penghuni' : 'Chat pemilik'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {mode === 'personal' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.contacts}>
          {contacts.map((contact) => (
            <TouchableOpacity
              key={contact.id}
              style={[styles.contactChip, selectedContactId === contact.id && styles.selectedContactChip]}
              onPress={() => setSelectedContactId(contact.id)}>
              <Text style={[styles.contactName, selectedContactId === contact.id && styles.selectedContactName]}>
                {contact.full_name}{contact.room ? ` · ${contact.room}` : ''}
              </Text>
            </TouchableOpacity>
          ))}
          {contacts.length === 0 && <Text style={styles.emptyContact}>Belum ada akun {contactRole} yang tersedia.</Text>}
        </ScrollView>
      )}

      {mode === 'grup' && (
        <View style={styles.groupNotice}>
          <Users size={16} color="#2563EB" />
          <Text style={styles.groupNoticeText}>Pesan grup berasal dari penghuni dan pemilik yang terdaftar.</Text>
        </View>
      )}

      {mode === 'personal' && selectedContact && (
        <Text style={styles.directTitle}>Percakapan dengan {selectedContact.full_name}</Text>
      )}

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.chatArea}>
        <ScrollView ref={scrollRef} contentContainerStyle={styles.messages}>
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
            const senderName = isMine ? 'Anda' : memberNames.get(message.sender_id) ?? 'Pengguna';
            const sender = contacts.find((contact) => contact.id === message.sender_id);
            return (
              <View key={message.id} style={[styles.messageRow, isMine && styles.mineRow]}>
                <View style={[styles.bubble, isMine ? styles.myBubble : styles.otherBubble]}>
                  {!isMine && mode === 'grup' && (
                    <Text style={styles.senderName}>{senderName}{sender?.role === 'pemilik' ? ' · Pemilik' : ''}</Text>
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
            placeholder={mode === 'grup' ? 'Tulis pesan untuk penghuni dan pemilik...' : 'Tulis pesan...'}
            placeholderTextColor="#94A3B8"
            value={draft}
            onChangeText={setDraft}
            multiline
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
          accessibilityLabel="Home">
          <Home size={21} color="#64748B" />
          <Text style={styles.navLabel}>Home</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} accessibilityRole="button" accessibilityLabel="Chat aktif">
          <MessageSquare size={21} color="#2563EB" />
          <Text style={[styles.navLabel, styles.navLabelActive]}>Chat</Text>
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
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  backButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
  headerText: { flex: 1 },
  eyebrow: { color: '#64748B', fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  title: { color: '#0F172A', fontSize: 17, fontWeight: '800' },
  tabs: { flexDirection: 'row', margin: 14, padding: 4, borderRadius: 12, backgroundColor: '#E2E8F0' },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 9 },
  activeTab: { backgroundColor: '#2563EB' },
  tabText: { color: '#475569', fontSize: 12, fontWeight: '700' },
  activeTabText: { color: '#FFFFFF' },
  contacts: { gap: 8, paddingHorizontal: 14, paddingBottom: 12 },
  contactChip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1' },
  selectedContactChip: { backgroundColor: '#DBEAFE', borderColor: '#2563EB' },
  contactName: { color: '#334155', fontSize: 12, fontWeight: '600' },
  selectedContactName: { color: '#1D4ED8' },
  emptyContact: { color: '#64748B', fontSize: 12, paddingVertical: 8 },
  groupNotice: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 14, marginBottom: 8, padding: 10, borderRadius: 10, backgroundColor: '#EFF6FF' },
  groupNoticeText: { flex: 1, color: '#1E40AF', fontSize: 12 },
  directTitle: { paddingHorizontal: 16, paddingBottom: 8, color: '#334155', fontSize: 13, fontWeight: '700' },
  chatArea: { flex: 1 },
  messages: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  messageRow: { flexDirection: 'row', justifyContent: 'flex-start' },
  mineRow: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '84%', padding: 11, borderRadius: 14 },
  otherBubble: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderTopLeftRadius: 4 },
  myBubble: { backgroundColor: '#2563EB', borderTopRightRadius: 4 },
  senderName: { marginBottom: 4, color: '#1D4ED8', fontSize: 11, fontWeight: '800' },
  messageText: { color: '#0F172A', fontSize: 14, lineHeight: 20 },
  myMessageText: { color: '#FFFFFF' },
  time: { alignSelf: 'flex-end', marginTop: 5, color: '#94A3B8', fontSize: 10 },
  myTime: { color: '#DBEAFE' },
  emptyState: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  emptyTitle: { color: '#334155', fontSize: 15, fontWeight: '700' },
  emptyText: { color: '#64748B', fontSize: 12, textAlign: 'center' },
  error: { marginHorizontal: 14, marginBottom: 8, padding: 10, borderRadius: 8, color: '#B91C1C', backgroundColor: '#FEF2F2', fontSize: 12 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  input: { flex: 1, maxHeight: 110, minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 16, color: '#0F172A', fontSize: 14 },
  sendButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2563EB' },
  disabledButton: { opacity: 0.5 },
  bottomNav: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 10, paddingBottom: 16, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  navItem: { minWidth: 64, alignItems: 'center', justifyContent: 'center', gap: 3 },
  navLabel: { color: '#64748B', fontSize: 11, fontWeight: '600' },
  navLabelActive: { color: '#2563EB', fontWeight: '800' },
});
