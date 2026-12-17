import AsyncStorage from '@react-native-async-storage/async-storage';
import { getSupabase } from './supabase';

const CHAT_LAST_SEEN_KEY_PREFIX = 'kossobat:chat:last-seen:';

export async function getLastSeenChatAt(userId: string): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(`${CHAT_LAST_SEEN_KEY_PREFIX}${userId}`);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export async function markChatAsSeen(userId: string, latestTimestamp = 0): Promise<void> {
  try {
    const safeTimestamp = Math.max(latestTimestamp, Date.now());
    await AsyncStorage.setItem(`${CHAT_LAST_SEEN_KEY_PREFIX}${userId}`, String(safeTimestamp));
  } catch {
    // Ignore storage write errors
  }
}

export async function fetchUnreadChatCount(): Promise<number> {
  const supabase = getSupabase();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return 0;

  const userId = authData.user.id;
  const { data, error } = await supabase
    .from('chat_messages')
    .select('created_at')
    .neq('sender_id', userId)
    .or(`recipient_id.is.null,recipient_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error || !data?.length) return 0;

  const lastSeenAt = await getLastSeenChatAt(userId);
  let unread = 0;
  for (const row of data) {
    const parsed = Date.parse(row.created_at);
    if (Number.isFinite(parsed) && parsed > lastSeenAt) {
      unread += 1;
    }
  }
  return unread;
}
