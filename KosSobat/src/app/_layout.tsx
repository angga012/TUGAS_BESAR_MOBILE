import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform, useColorScheme } from 'react-native';
import { openNotificationDestination, registerForPushNotificationsAsync } from '../services/notification';
import { getSupabase } from '../services/supabase';
import { syncQueuedPaymentConfirmations } from '../services/offlineStorage';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const router = useRouter();

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const openResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      openNotificationDestination(response.notification.request.content.data, (route) => router.push(route as any));
    };
    void Notifications.getLastNotificationResponseAsync().then(openResponse);
    const responseListener = Notifications.addNotificationResponseReceivedListener(openResponse);
    const { data: authListener } = getSupabase().auth.onAuthStateChange((_event, session) => {
      if (session) setTimeout(() => { void registerForPushNotificationsAsync(); }, 0);
    });
    return () => {
      responseListener.remove();
      authListener.subscription.unsubscribe();
    };
  }, [router]);

  useEffect(() => {
    SplashScreen.hideAsync();
    const syncPending = () => {
      if (AppState.currentState === 'active') {
        void syncQueuedPaymentConfirmations().catch((error) => console.warn('Sinkronisasi pembayaran tertunda:', error));
      }
    };
    syncPending();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncPending();
    });
    const timer = setInterval(syncPending, 30000);
    return () => { subscription.remove(); clearInterval(timer); };
  }, []);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="register" options={{ headerShown: false }} />
        <Stack.Screen name="home" options={{ headerShown: false }} />
        <Stack.Screen name="payment" options={{ headerShown: false }} />
        <Stack.Screen name="complaint" options={{ headerShown: false }} />
        <Stack.Screen name="explore" options={{ headerShown: false }} />
        <Stack.Screen name="location" options={{ headerShown: false }} />
        <Stack.Screen name="rooms" options={{ headerShown: false }} />
        <Stack.Screen name="announcements" options={{ headerShown: false }} />
        <Stack.Screen name="notifications" options={{ headerShown: false }} />
        <Stack.Screen name="forum" options={{ headerShown: false }} />
        <Stack.Screen name="profile" options={{ headerShown: false }} />
        <Stack.Screen name="owner-home" options={{ headerShown: false }} />
        <Stack.Screen name="owner-rooms" options={{ headerShown: false }} />
        <Stack.Screen name="owner-reports" options={{ headerShown: false }} />
        <Stack.Screen name="owner-payments" options={{ headerShown: false }} />
        <Stack.Screen name="owner-forum" options={{ headerShown: false }} />
        <Stack.Screen name="owner-profile" options={{ headerShown: false }} />
      </Stack>
    </ThemeProvider>
  );
}