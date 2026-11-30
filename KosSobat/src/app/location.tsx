import { router } from 'expo-router';
import { Accelerometer } from 'expo-sensors';
import { ArrowLeft, LocateFixed, MapPin, MapPinned, RefreshCw, Smartphone } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getCurrentLocation, type CurrentLocation } from '../services/location';

export default function LocationScreen() {
  const [location, setLocation] = useState<CurrentLocation | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [shakeEnabled, setShakeEnabled] = useState(false);
  const [sensorError, setSensorError] = useState<string | null>(null);
  const [lastShake, setLastShake] = useState<string | null>(null);

  const refreshLocation = useCallback(async () => {
    setLoadingLocation(true);
    setLocationError(null);
    try {
      const current = await getCurrentLocation();
      setLocation(current);
    } catch (error) {
      setLocationError(error instanceof Error ? error.message : 'Lokasi tidak dapat diambil. Periksa izin dan GPS perangkat.');
    } finally {
      setLoadingLocation(false);
    }
  }, []);

  const toggleShakeSensor = async () => {
    if (shakeEnabled) {
      setShakeEnabled(false);
      setSensorError(null);
      return;
    }
    try {
      const permission = await Accelerometer.requestPermissionsAsync();
      if (!permission.granted) {
        setSensorError('Izin sensor gerak tidak diberikan.');
        return;
      }
      const available = await Accelerometer.isAvailableAsync();
      if (!available) {
        setSensorError('Akselerometer tidak tersedia pada perangkat ini.');
        return;
      }
      setSensorError(null);
      setShakeEnabled(true);
    } catch (error) {
      setSensorError(error instanceof Error ? error.message : 'Sensor gerak tidak dapat diaktifkan.');
    }
  };

  useEffect(() => {
    if (!shakeEnabled) return;
    let subscription: ReturnType<typeof Accelerometer.addListener> | null = null;
    let previous: { x: number; y: number; z: number } | null = null;
    let lastDetectedAt = 0;

    Accelerometer.setUpdateInterval(200);
    subscription = Accelerometer.addListener(({ x, y, z }) => {
      if (previous) {
        const movement = Math.sqrt((x - previous.x) ** 2 + (y - previous.y) ** 2 + (z - previous.z) ** 2);
        const now = Date.now();
        if (movement > 1.15 && now - lastDetectedAt > 1800) {
          lastDetectedAt = now;
          setLastShake(new Date(now).toLocaleTimeString('id-ID'));
          void refreshLocation();
        }
      }
      previous = { x, y, z };
    });

    return () => {
      subscription?.remove();
    };
  }, [shakeEnabled, refreshLocation]);

  const openMap = async () => {
    if (!location) return;
    const url = `https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`;
    try { await Linking.openURL(url); }
    catch { Alert.alert('Peta tidak dapat dibuka', 'Coba lagi saat perangkat memiliki koneksi internet.'); }
  };

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <View style={styles.header}>
      <TouchableOpacity style={styles.iconButton} onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} accessibilityRole="button" accessibilityLabel="Kembali"><ArrowLeft size={20} color="#0F172A" /></TouchableOpacity>
      <View style={styles.headerText}><Text style={styles.heading}>Lokasi & Sensor</Text><Text style={styles.subheading}>Posisi perangkat dan gerakan ponsel</Text></View>
      <View style={{ width: 40 }} />
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.intro}>
        <View style={styles.introIcon}><MapPinned size={23} color="#2563EB" /></View>
        <Text style={styles.title}>Lokasi perangkat</Text>
        <Text style={styles.body}>Ambil posisi GPS saat ini, lalu buka titik tersebut di Google Maps. Lokasi hanya diambil saat kamu menekan tombol atau menggoyangkan ponsel dengan sensor aktif.</Text>
        <TouchableOpacity style={styles.primaryButton} onPress={() => void refreshLocation()} disabled={loadingLocation} accessibilityRole="button">
          {loadingLocation ? <ActivityIndicator color="#FFFFFF" /> : <><LocateFixed size={17} color="#FFFFFF" /><Text style={styles.primaryText}>{location ? 'Perbarui lokasi saya' : 'Ambil lokasi saya'}</Text></>}
        </TouchableOpacity>
      </View>

      {locationError ? <View style={styles.errorCard}><Text style={styles.errorText}>{locationError}</Text></View> : null}
      {location ? <View style={styles.locationCard}>
        <View style={styles.row}><MapPin size={18} color="#15803D" /><Text style={styles.cardTitle}>Koordinat saat ini</Text></View>
        <Text style={styles.coordinate}>Lintang: {location.latitude.toFixed(6)}</Text>
        <Text style={styles.coordinate}>Bujur: {location.longitude.toFixed(6)}</Text>
        {location.accuracy !== null ? <Text style={styles.muted}>Ketelitian sekitar {Math.round(location.accuracy)} meter</Text> : null}
        <TouchableOpacity style={styles.mapButton} onPress={() => void openMap()}><MapPinned size={16} color="#2563EB"/><Text style={styles.mapButtonText}>Lihat di Google Maps</Text></TouchableOpacity>
      </View> : null}

      <View style={styles.sensorCard}>
        <View style={styles.row}><Smartphone size={18} color="#7C3AED" /><Text style={styles.cardTitle}>Sensor akselerometer</Text></View>
        <Text style={styles.body}>Aktifkan deteksi gerakan. Setelah lokasi berhasil diambil, goyangkan ponsel untuk memperbarui posisi GPS.</Text>
        <TouchableOpacity style={[styles.sensorButton, shakeEnabled && styles.sensorButtonActive, !location && styles.buttonDisabled]} onPress={() => void toggleShakeSensor()} disabled={!location} accessibilityRole="switch" accessibilityState={{ checked: shakeEnabled, disabled: !location }}>
          <Text style={[styles.sensorButtonText, shakeEnabled && styles.sensorButtonTextActive]}>{shakeEnabled ? 'Matikan deteksi goyangan' : 'Aktifkan deteksi goyangan'}</Text>
        </TouchableOpacity>
        {!location ? <Text style={styles.muted}>Ambil lokasi terlebih dahulu untuk mengaktifkan sensor.</Text> : null}
        {shakeEnabled ? <Text style={styles.sensorActive}>Sensor aktif. Goyangkan ponsel untuk memperbarui lokasi.</Text> : null}
        {lastShake ? <Text style={styles.muted}>Gerakan terakhir terdeteksi pukul {lastShake}.</Text> : null}
        {sensorError ? <Text style={styles.errorText}>{sensorError}</Text> : null}
      </View>

      <Text style={styles.privacyNote}>Aplikasi hanya memakai lokasi saat fitur ini dibuka. Pelacakan lokasi latar belakang tidak digunakan.</Text>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }, headerText: { flex: 1 }, heading: { color: '#0F172A', fontSize: 16, fontWeight: '800' }, subheading: { color: '#64748B', fontSize: 11 },
  content: { flexGrow: 1, padding: 16, gap: 12 }, intro: { alignItems: 'flex-start', gap: 10, padding: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16 }, introIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#EFF6FF' }, title: { color: '#0F172A', fontSize: 17, fontWeight: '900' }, body: { color: '#64748B', fontSize: 12, lineHeight: 19 },
  primaryButton: { minHeight: 43, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'stretch', marginTop: 3, borderRadius: 10, backgroundColor: '#2563EB' }, primaryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' }, locationCard: { gap: 8, padding: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D1FAE5', borderRadius: 15 }, row: { flexDirection: 'row', alignItems: 'center', gap: 8 }, cardTitle: { color: '#0F172A', fontSize: 14, fontWeight: '800' }, coordinate: { color: '#334155', fontSize: 13, fontVariant: ['tabular-nums'] }, muted: { color: '#64748B', fontSize: 11, lineHeight: 17 }, mapButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 4, borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 10, backgroundColor: '#EFF6FF' }, mapButtonText: { color: '#1D4ED8', fontSize: 12, fontWeight: '800' },
  sensorCard: { gap: 10, padding: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DDD6FE', borderRadius: 15 }, sensorButton: { minHeight: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#C4B5FD', borderRadius: 10, backgroundColor: '#F5F3FF' }, sensorButtonActive: { borderColor: '#6D28D9', backgroundColor: '#6D28D9' }, sensorButtonText: { color: '#6D28D9', fontSize: 12, fontWeight: '800' }, sensorButtonTextActive: { color: '#FFFFFF' }, buttonDisabled: { opacity: 0.45 }, sensorActive: { color: '#15803D', fontSize: 12, fontWeight: '700' }, errorCard: { padding: 13, borderRadius: 11, backgroundColor: '#FEF2F2' }, errorText: { color: '#B91C1C', fontSize: 12, lineHeight: 18 }, privacyNote: { paddingHorizontal: 4, color: '#64748B', fontSize: 11, lineHeight: 17, textAlign: 'center' },
});