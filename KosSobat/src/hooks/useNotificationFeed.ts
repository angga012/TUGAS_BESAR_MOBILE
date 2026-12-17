import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  countUnreadNotifications,
  fetchNotificationFeed,
  getLastSeenNotificationAt,
  markNotificationsAsSeen,
  recordAnnouncementRealtimeUpdate,
  subscribeNotificationsSeen,
  type NotificationFeedResult,
  type OwnerNotice,
  type ResidentNotificationItem,
} from '../services/notificationFeed';
import { getSupabase } from '../services/supabase';

let cachedNotificationFeed: NotificationFeedResult | null = null;

type UseNotificationFeedOptions = {
  markSeenOnFocus?: boolean;
};

function getFeedTimestamps(feed: NotificationFeedResult): string[] {
  return feed.isOwner
    ? feed.ownerNotices.map((item) => item.created_at)
    : feed.residentItems.map((item) => item.created_at);
}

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
  const pendingRefetchRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const syncUnreadState = useCallback(async (
    userId: string,
    timestamps: string[],
    latestTimestamp: number,
  ) => {
    if (markSeenOnFocus) {
      await markNotificationsAsSeen(userId, latestTimestamp);
      if (isMountedRef.current) setUnreadCount(0);
      return;
    }
    const lastSeenAt = await getLastSeenNotificationAt(userId);
    if (isMountedRef.current) {
      setUnreadCount(countUnreadNotifications(timestamps, lastSeenAt));
    }
  }, [markSeenOnFocus]);

  const loadNotifications = useCallback(async (silent = false) => {
    if (isFetchingRef.current) {
      pendingRefetchRef.current = true;
      return;
    }
    isFetchingRef.current = true;
    let currentSilent = silent;
    try {
      do {
        pendingRefetchRef.current = false;
        const hasCachedData = cachedNotificationFeed !== null;
        if (!currentSilent && !hasCachedData && isMountedRef.current) setIsLoading(true);
        if (isMountedRef.current) setError(null);
        try {
          const feed = await fetchNotificationFeed();
          const switchedUser = userIdRef.current !== null && userIdRef.current !== feed.userId;
          cachedNotificationFeed = feed;
          userIdRef.current = feed.userId;
          latestTimestampRef.current = feed.latestTimestamp;

          if (isMountedRef.current) {
            setIsOwner(feed.isOwner);
            setOwnerNotices(feed.ownerNotices);
            setResidentItems(feed.residentItems);
            if (switchedUser) setUnreadCount(0);
          }

          await syncUnreadState(feed.userId, getFeedTimestamps(feed), feed.latestTimestamp);
        } catch (loadError) {
          if (!hasCachedData && isMountedRef.current) {
            setError(loadError instanceof Error ? loadError.message : 'Notifikasi gagal dimuat.');
          }
        } finally {
          if (isMountedRef.current) setIsLoading(false);
        }
        currentSilent = true;
      } while (pendingRefetchRef.current && isMountedRef.current);
    } finally {
      pendingRefetchRef.current = false;
      isFetchingRef.current = false;
    }
  }, [syncUnreadState]);

  useFocusEffect(
    useCallback(() => {
      if (markSeenOnFocus && userIdRef.current && latestTimestampRef.current > 0) {
        void markNotificationsAsSeen(userIdRef.current, latestTimestampRef.current);
        setUnreadCount(0);
      }
      void loadNotifications(false);
    }, [loadNotifications, markSeenOnFocus]),
  );

  useEffect(() => {
    const unsubscribeSeen = subscribeNotificationsSeen((seenUserId, seenAt) => {
      if (!isMountedRef.current || seenUserId !== userIdRef.current) return;
      if (cachedNotificationFeed && cachedNotificationFeed.userId === seenUserId) {
        setUnreadCount(countUnreadNotifications(getFeedTimestamps(cachedNotificationFeed), seenAt));
      } else {
        setUnreadCount(0);
      }
    });

    const supabase = getSupabase();
    const channelId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const channel = typeof supabase.channel === 'function'
      ? supabase
        .channel(`realtime-notifications-${channelId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, (payload: {
          eventType?: string;
          commit_timestamp?: string;
          new?: { id?: string; updated_at?: string | null };
        }) => {
          if (payload?.eventType === 'UPDATE' && payload?.new?.id) {
            recordAnnouncementRealtimeUpdate(
              payload.new.id,
              payload.new.updated_at || payload.commit_timestamp,
            );
          }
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
        .subscribe()
      : null;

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

    const authListenerResult = typeof supabase.auth.onAuthStateChange === 'function'
      ? supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          cachedNotificationFeed = null;
          userIdRef.current = null;
          latestTimestampRef.current = 0;
          if (isMountedRef.current) {
            setOwnerNotices([]);
            setResidentItems([]);
            setUnreadCount(0);
          }
        } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          if (session?.access_token && typeof supabase.realtime?.setAuth === 'function') {
            void supabase.realtime.setAuth(session.access_token);
          }
          if (event === 'SIGNED_IN' && session?.user?.id !== userIdRef.current) {
            cachedNotificationFeed = null;
            void loadNotifications(false);
          }
        }
      })
      : null;

    return () => {
      unsubscribeSeen();
      if (channel && typeof supabase.removeChannel === 'function') {
        void supabase.removeChannel(channel);
      }
      appStateSub.remove();
      clearInterval(pollTimer);
      authListenerResult?.data.subscription.unsubscribe();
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
