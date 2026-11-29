// src/services/location.ts
// Helper for getting device location using expo-location

import * as Location from 'expo-location';
import { Platform } from 'react-native';

export async function getCurrentLocation() {
  try {
    // Request permission
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      console.warn('Location permission not granted');
      return null;
    }
    const location = await Location.getCurrentPositionAsync({});
    const { latitude, longitude } = location.coords;
    return { latitude, longitude };
  } catch (e) {
    console.error('Error fetching location', e);
    return null;
  }
}

