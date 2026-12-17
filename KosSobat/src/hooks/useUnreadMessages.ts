import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { fetchUnreadChatCount } from '../services/chatBadge';
import { getSupabase } from '../services/supabase';

export function useUnreadMessages() {
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = useCallback(async () => {
    try {
      const count = await fetchUnreadChatCount();
      setUnreadCount(count);
    } catch {
      // Keep previous badge count on transient errors
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshUnread();
    }, [refreshUnread]),
  );

  useEffect(() => {
    const supabase = getSupabase();
    const channelId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const channel = supabase
      .channel(`realtime-unread-chat-${channelId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, () => {
        void refreshUnread();
      })
      .subscribe();

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshUnread();
      }
    });

    const pollTimer = setInterval(() => {
      if (AppState.currentState === 'active') {
        void refreshUnread();
      }
    }, 5000);

    return () => {
      void supabase.removeChannel(channel);
      appStateSub.remove();
      clearInterval(pollTimer);
    };
  }, [refreshUnread]);

  return {
    unreadCount,
    hasUnread: unreadCount > 0,
  };
}
