import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Accelerometer } from 'expo-sensors';
import LocationScreen, { isShakeDetected } from '../src/app/location';
import { getCurrentLocation } from '../src/services/location';

jest.mock('expo-router', () => ({ router: { canGoBack: jest.fn(() => false), back: jest.fn(), replace: jest.fn() } }));
jest.mock('../src/services/location', () => ({ getCurrentLocation: jest.fn() }));
jest.mock('lucide-react-native', () => ({
  ArrowLeft: () => null,
  LocateFixed: () => null,
  MapPin: () => null,
  MapPinned: () => null,
  Smartphone: () => null,
}));

let listenerCallback: ((data: { x: number; y: number; z: number; timestamp: number }) => void) | null = null;
const mockRemove = jest.fn();

jest.mock('expo-sensors', () => ({
  Accelerometer: {
    requestPermissionsAsync: jest.fn(),
    isAvailableAsync: jest.fn(),
    setUpdateInterval: jest.fn(),
    addListener: jest.fn((cb: (data: { x: number; y: number; z: number; timestamp: number }) => void) => {
      listenerCallback = cb;
      return { remove: mockRemove };
    }),
  },
}));

const mockGetCurrentLocation = getCurrentLocation as jest.MockedFunction<typeof getCurrentLocation>;
const mockRequestPermissions = Accelerometer.requestPermissionsAsync as jest.Mock;
const mockIsAvailable = Accelerometer.isAvailableAsync as jest.Mock;
const mockSetUpdateInterval = Accelerometer.setUpdateInterval as jest.Mock;

describe('isShakeDetected', () => {
  it('ignores stationary and gentle tilt readings', () => {
    expect(isShakeDetected({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 1 }, false)).toBe(false);
    expect(isShakeDetected({ x: 0.25, y: 0.1, z: 0.96 }, { x: 0, y: 0, z: 1 }, false)).toBe(false);
  });

  it('detects shake from g-force deviation on native', () => {
    expect(isShakeDetected({ x: 0.9, y: 0.9, z: 1.1 }, { x: 0.8, y: 0.8, z: 1.0 }, false)).toBe(true);
  });

  it('detects shake from sudden delta on native and web', () => {
    expect(isShakeDetected({ x: 0.7, y: -0.5, z: 0.8 }, { x: -0.2, y: 0.2, z: 0.9 }, false)).toBe(true);
    expect(isShakeDetected({ x: 1.2, y: 0, z: 0 }, { x: 0.1, y: 0, z: 0 }, true)).toBe(true);
  });
});

describe('LocationScreen accelerometer sensor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listenerCallback = null;
    mockRequestPermissions.mockResolvedValue({ granted: true });
    mockIsAvailable.mockResolvedValue(true);
    mockGetCurrentLocation.mockResolvedValue({
      latitude: -6.914744,
      longitude: 107.60981,
      accuracy: 12,
    });
  });

  it('allows activating sensor without waiting for location and refreshes GPS on shake', async () => {
    const view = await render(<LocationScreen />);

    await fireEvent.press(view.getByText('Aktifkan deteksi goyangan'));

    await waitFor(() => {
      expect(mockRequestPermissions).toHaveBeenCalled();
      expect(mockIsAvailable).toHaveBeenCalled();
      expect(mockSetUpdateInterval).toHaveBeenCalledWith(100);
      expect(view.getByText(/Sensor aktif/)).toBeTruthy();
    });

    expect(listenerCallback).not.toBeNull();

    await act(async () => {
      listenerCallback?.({ x: 0, y: 0, z: 1, timestamp: 1 });
      listenerCallback?.({ x: 1.3, y: 0.9, z: 1.1, timestamp: 2 });
    });

    await waitFor(() => {
      expect(mockGetCurrentLocation).toHaveBeenCalledTimes(1);
      expect(view.getByText('Lintang: -6.914744')).toBeTruthy();
      expect(view.getByText('Bujur: 107.609810')).toBeTruthy();
      expect(view.getByText(/Gerakan terakhir terdeteksi pukul/)).toBeTruthy();
    });

    // Rapid shake within cooldown should not trigger duplicate GPS fetch
    await act(async () => {
      listenerCallback?.({ x: -1.2, y: -0.9, z: 1.2, timestamp: 3 });
    });
    expect(mockGetCurrentLocation).toHaveBeenCalledTimes(1);

    await fireEvent.press(view.getByText('Matikan deteksi goyangan'));
    await waitFor(() => {
      expect(mockRemove).toHaveBeenCalledTimes(1);
    });
  }, 15000);

  it('shows error message when accelerometer is unavailable', async () => {
    mockIsAvailable.mockResolvedValue(false);
    const view = await render(<LocationScreen />);

    await fireEvent.press(view.getByText('Aktifkan deteksi goyangan'));

    expect(await view.findByText('Akselerometer tidak tersedia pada perangkat ini.')).toBeTruthy();
  });
});

