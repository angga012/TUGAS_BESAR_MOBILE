import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { getSupabase } from './supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldSetNotificationCount: false,
  }),
});

export async function registerForPushNotificationsAsync() {
  try {
    const supabase = getSupabase();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;

    const { status: currentStatus } = await Notifications.getPermissionsAsync();
    const finalStatus = currentStatus === 'granted'
      ? currentStatus
      : (await Notifications.requestPermissionsAsync()).status;
    if (finalStatus !== 'granted') return null;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
    const tokenData = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();
    const token = tokenData.data;
    const { error } = await (supabase.from('device_push_tokens' as never) as any)
      .upsert({ user_id: auth.user.id, expo_push_token: token, updated_at: new Date().toISOString() }, { onConflict: 'expo_push_token' });
    if (error) throw error;
    return token;
  } catch (error) {
    console.warn('Pendaftaran notifikasi gagal:', error);
    return null;
  }
}

export async function notifyAppEvent(event: 'report_created' | 'report_status' | 'invoice_created' | 'payment_confirmation' | 'announcement_created', recordId: string) {
  try {
    const { error } = await (getSupabase().functions as any).invoke('send-push', { body: { event, recordId } });
    if (error) console.warn('Notifikasi tidak terkirim:', error.message);
  } catch (error) {
    console.warn('Notifikasi tidak terkirim:', error);
  }
}

export async function openNotificationDestination(data: unknown, navigate: (route: string) => void) {
  if (!data || typeof data !== 'object') return;
  const route = (data as { route?: unknown }).route;
  const allowed = new Set(['/announcements', '/owner-reports', '/complaint', '/payment', '/owner-payments']);
  if (typeof route === 'string' && allowed.has(route)) navigate(route);
}
export async function unregisterPushNotificationsAsync() {
  try {
    const supabase = getSupabase();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
    const tokenData = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();
    const token = tokenData.data;
    const { error } = await (supabase.from('device_push_tokens' as never) as any)
      .delete().eq('user_id', auth.user.id).eq('expo_push_token', token);
    if (error) console.warn('Pendaftaran perangkat gagal dihapus:', error.message);
  } catch (error) {
    console.warn('Pendaftaran perangkat gagal dihapus:', error);
  }
}
