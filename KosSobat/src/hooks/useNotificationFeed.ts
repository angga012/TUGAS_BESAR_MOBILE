import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  countUnreadNotifications,
  fetchNotificationFeed,
  getLastSeenNotificationAt,
  markNotificationsAsSeen,
  type OwnerNotice,
  type ResidentNotificationItem,
} from '../services/notificationFeed';
import { getSupabase } from '../services/supabase';

type UseNotificationFeedOptions = {
  markSeenOnFocus?: boolean;
};

export function useNotificationFeed({ markSeenOnFocus = false }: UseNotificationFeedOptions = {}) {
  const [isOwner, setIsOwner] = useState(false);
  const [ownerNotices, setOwnerNotices] = useState<OwnerNotice[]>([]);
  const [residentItems, setResidentItems] = useState<ResidentNotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const userIdRef = useRef<string | null>(null);
  const latestTimestampRef = useRef(0);

  const syncUnreadState = useCallback(async (
    userId: string,
    timestamps: string[],
    latestTimestamp: number,
  ) => {
    if (markSeenOnFocus) {
      await markNotificationsAsSeen(userId, latestTimestamp);
      setUnreadCount(0);
      return;
    }
    const lastSeenAt = await getLastSeenNotificationAt(userId);
    setUnreadCount(countUnreadNotifications(timestamps, lastSeenAt));
  }, [markSeenOnFocus]);

  const loadNotifications = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const feed = await fetchNotificationFeed();
      userIdRef.current = feed.userId;
      latestTimestampRef.current = feed.latestTimestamp;
      setIsOwner(feed.isOwner);
      setOwnerNotices(feed.ownerNotices);
      setResidentItems(feed.residentItems);

      const timestamps = feed.isOwner
        ? feed.ownerNotices.filter((item) => item.kind !== 'pengingat').map((item) => item.created_at)
        : feed.residentItems.map((item) => item.created_at);

      await syncUnreadState(feed.userId, timestamps, feed.latestTimestamp);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Notifikasi gagal dimuat.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [syncUnreadState]);

  useFocusEffect(
    useCallback(() => {
      void loadNotifications(false);
    }, [loadNotifications]),
  );

  useEffect(() => {
    const supabase = getSupabase();
    const channelId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const channel = supabase
      .channel(`realtime-notifications-${channelId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, () => {
        void loadNotifications(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance_reports' }, () => {
        void loadNotifications(true);
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, () => {
        void loadNotifications(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, () => {
        void loadNotifications(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_confirmations' }, () => {
        void loadNotifications(true);
      })
      .subscribe();

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void loadNotifications(true);
      }
    });

    const pollTimer = setInterval(() => {
      if (AppState.currentState === 'active') {
        void loadNotifications(true);
      }
    }, 5000);

    return () => {
      void supabase.removeChannel(channel);
      appStateSub.remove();
      clearInterval(pollTimer);
    };
  }, [loadNotifications]);

  return {
    isOwner,
    ownerNotices,
    residentItems,
    isLoading,
    error,
    unreadCount,
    hasUnread: unreadCount > 0,
    refresh: () => loadNotifications(false),
  };
}
