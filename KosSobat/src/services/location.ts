import * as Location from 'expo-location';

export type CurrentLocation = { latitude: number; longitude: number; accuracy: number | null };

export async function getCurrentLocation(): Promise<CurrentLocation> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted') {
    throw new Error(permission.canAskAgain
      ? 'Izin lokasi belum diberikan. Izinkan akses lokasi saat aplikasi digunakan.'
      : 'Akses lokasi diblokir. Aktifkan izin lokasi KosSobat melalui Pengaturan perangkat.');
  }

  const result = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return {
    latitude: result.coords.latitude,
    longitude: result.coords.longitude,
    accuracy: result.coords.accuracy,
  };
}