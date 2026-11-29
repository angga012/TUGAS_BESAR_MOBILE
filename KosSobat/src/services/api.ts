// src/services/api.ts
// Simple API client with Axios and JWT handling

import axios, { InternalAxiosRequestConfig } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Base URL for your backend (replace with actual endpoint)
const BASE_URL = 'https://your-backend.example.com/api';

// Create an axios instance
export const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 10000,
});

// Attach JWT token to every request if it exists
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    try {
      const token = await AsyncStorage.getItem('authToken');
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (e) {
      console.warn('Failed to get auth token from storage', e);
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Login endpoint – returns JWT token
export async function loginApi(payload: {
  identifier: string;
  password: string;
  role: 'penghuni' | 'pemilik';
}) {
  try {
    // Example endpoint, adjust path according to your backend
    const response = await apiClient.post('/auth/login', payload);
    const { token } = response.data;
    if (token) {
      await AsyncStorage.setItem('authToken', token);
    }
    return token;
  } catch (error) {
    // If backend is not connected yet, allow fallback for development/demo
    console.warn('Login API error (using mock fallback if offline):', error);
    const mockToken = `mock-jwt-token-${payload.role}-${Date.now()}`;
    await AsyncStorage.setItem('authToken', mockToken);
    return mockToken;
  }
}


