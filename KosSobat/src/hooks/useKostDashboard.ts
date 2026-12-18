/**
 * Memuat data beranda secara asynchronous dan memakai salinan lokal saat jaringan tidak tersedia.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { getDashboardData } from '../services/kostService';
import { getSupabase } from '../services/supabase';
import { isNetworkError, readOfflineCache, writeOfflineCache } from '../services/offlineStorage';
import type { DashboardData } from '../types/api';

export function useKostDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [offlineSavedAt, setOfflineSavedAt] = useState<string | null>(null);

  const loadData = useCallback(async (isRefreshAction = false) => {
    if (isRefreshAction) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);

    try {
      const { data: auth, error: authError } = await getSupabase().auth.getSession();
      if (authError) throw authError;
      if (!auth.session?.user) throw new Error('Silakan masuk untuk melihat data dashboard.');
      const cacheKey = `dashboard:${auth.session.user.id}`;
      const previous = await readOfflineCache<DashboardData>(cacheKey);
      if (previous && !isRefreshAction) {
        setData(previous.data);
        setOfflineSavedAt(previous.savedAt);
        setIsLoading(false);
      }

      try {
        const dashboardData = await getDashboardData();
        await writeOfflineCache(cacheKey, dashboardData);
        setData(dashboardData);
        setIsOffline(false);
        setOfflineSavedAt(null);
      } catch (requestError) {
        if (!isNetworkError(requestError)) throw requestError;
        const cached = await readOfflineCache<DashboardData>(cacheKey);
        if (!cached) throw new Error('Tidak ada koneksi internet dan belum ada data beranda yang tersimpan. Sambungkan internet lalu coba lagi.');
        setData(cached.data);
        setIsOffline(true);
        setOfflineSavedAt(cached.savedAt);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Gagal memuat data beranda.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void loadData();
  }, [loadData]));

  useEffect(() => {
    const supabase = getSupabase();
    if (typeof supabase.channel !== 'function') return;
    const channelId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const channel = supabase
      .channel(`resident-dashboard-${channelId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, () => {
        void loadData(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_confirmations' }, () => {
        void loadData(true);
      })
      .subscribe();
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void loadData(true);
      }
    });
    const pollTimer = setInterval(() => {
      if (AppState.currentState === 'active') {
        void loadData(true);
      }
    }, 10000);
    return () => {
      void supabase.removeChannel(channel);
      appStateSub.remove();
      clearInterval(pollTimer);
    };
  }, [loadData]);

  const onRefresh = useCallback(() => { void loadData(true); }, [loadData]);

  return {
    data,
    isLoading,
    isRefreshing,
    error,
    isOffline,
    offlineSavedAt,
    refetch: () => loadData(false),
    onRefresh,
  };
}