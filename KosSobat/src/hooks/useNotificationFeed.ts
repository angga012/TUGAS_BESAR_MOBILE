import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  countUnreadNotifications,
  fetchNotificationFeed,
  getLastSeenNotificationAt,
  markNotificationsAsSeen,
  type NotificationFeedResult,
  type OwnerNotice,
  type ResidentNotificationItem,
} from '../services/notificationFeed';
import { getSupabase } from '../services/supabase';

let cachedNotificationFeed: NotificationFeedResult | null = null;

type UseNotificationFeedOptions = {
  markSeenOnFocus?: boolean;
};

export function useNotificationFeed({ markSeenOnFocus = false }: UseNotificationFeedOptions = {}) {
  const [isOwner, setIsOwner] = useState(cachedNotificationFeed?.isOwner ?? false);
  const [ownerNotices, setOwnerNotices] = useState<OwnerNotice[]>(cachedNotificationFeed?.ownerNotices ?? []);
  const [residentItems, setResidentItems] = useState<ResidentNotificationItem[]>(cachedNotificationFeed?.residentItems ?? []);
  const [isLoading, setIsLoading] = useState(cachedNotificationFeed === null);
  const [error, setError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const userIdRef = useRef<string | null>(cachedNotificationFeed?.userId ?? null);
  const latestTimestampRef = useRef(cachedNotificationFeed?.latestTimestamp ?? 0);
  const isFetchingRef = useRef(false);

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
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    const hasCachedData = cachedNotificationFeed !== null;
    if (!silent && !hasCachedData) setIsLoading(true);
    setError(null);
    try {
      const feed = await fetchNotificationFeed();
      cachedNotificationFeed = feed;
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
      if (!hasCachedData) {
        setError(loadError instanceof Error ? loadError.message : 'Notifikasi gagal dimuat.');
      }
    } finally {
      isFetchingRef.current = false;
      setIsLoading(false);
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
    }, 30000);

    const { data: authSub } = getSupabase().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        cachedNotificationFeed = null;
      }
    });

    return () => {
      void supabase.removeChannel(channel);
      appStateSub.remove();
      clearInterval(pollTimer);
      authSub.subscription.unsubscribe();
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
