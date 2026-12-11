/* eslint-disable @typescript-eslint/no-require-imports */
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import LoginScreen from '../src/app/index';
import { getSupabase } from '../src/services/supabase';
import { loginApi } from '../src/services/supabaseAuth';

jest.mock('expo-router', () => ({
  router: {
    replace: jest.fn(),
    push: jest.fn(),
  },
  useLocalSearchParams: jest.fn(() => ({})),
}));

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: any) => <View {...props}>{children}</View>,
    useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
  };
});

jest.mock('react-native-svg', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: ({ children, ...props }: any) => <View {...props}>{children}</View>,
    Defs: ({ children, ...props }: any) => <View {...props}>{children}</View>,
    LinearGradient: ({ children, ...props }: any) => <View {...props}>{children}</View>,
    Rect: (props: any) => <View {...props} />,
    Stop: (props: any) => <View {...props} />,
  };
});

jest.mock('lucide-react-native', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const icon = (name: string) => function MockIcon() {
    return <Text accessibilityLabel={name} />;
  };
  return {
    Building2: icon('Building2'),
    Eye: icon('Eye'),
    EyeOff: icon('EyeOff'),
    User: icon('User'),
  };
});

const mockGetSession = jest.fn();
const mockResetPasswordForEmail = jest.fn();
const mockSignOut = jest.fn();

jest.mock('../src/services/supabase', () => ({
  getSupabase: jest.fn(),
}));

jest.mock('../src/services/supabaseAuth', () => ({
  getConfiguredOwnerEmail: jest.fn(() => null),
  isAllowedOwnerEmail: jest.fn(() => true),
  loginApi: jest.fn(),
  resendSignupConfirmation: jest.fn(),
}));

const mockLoginApi = loginApi as jest.MockedFunction<typeof loginApi>;
const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;
const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock;

describe('LoginScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseLocalSearchParams.mockReturnValue({});
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockResetPasswordForEmail.mockResolvedValue({ error: null });
    mockGetSupabase.mockReturnValue({
      auth: {
        getSession: mockGetSession,
        resetPasswordForEmail: mockResetPasswordForEmail,
        signOut: mockSignOut,
      },
      from: jest.fn(),
    } as any);
  });

  it('renders blue gradient header with greeting and side KosSobat logo without Google, Facebook, or Apple buttons', async () => {
    const view = await render(<LoginScreen />);

    expect(await view.findByTestId('brand-logo')).toBeTruthy();
    expect(view.getByText('Halo,')).toBeTruthy();
    expect(view.getByText('Masuk!')).toBeTruthy();
    expect(view.getByText('Penghuni')).toBeTruthy();
    expect(view.getByText('Pemilik Kos')).toBeTruthy();
    expect(view.getByText('Nomor Telepon atau Alamat Surel')).toBeTruthy();
    expect(view.getByText('Kata Sandi')).toBeTruthy();
    expect(view.getByTestId('login-submit-button')).toBeTruthy();

    expect(view.queryByText('Google')).toBeNull();
    expect(view.queryByText('Facebook')).toBeNull();
    expect(view.queryByText('Apple')).toBeNull();
    expect(view.queryByText('Or')).toBeNull();
  });

  it('switches to Pemilik Kos using the same login layout and submits owner credentials', async () => {
    mockLoginApi.mockResolvedValueOnce({} as any);
    const view = await render(<LoginScreen />);

    await view.findByTestId('role-tab-pemilik');
    await fireEvent.press(view.getByTestId('role-tab-pemilik'));

    expect(view.getByText('Nomor Telepon atau Alamat Surel')).toBeTruthy();
    expect(view.getByText('Akses khusus akun pemilik kos terdaftar')).toBeTruthy();
    expect(view.queryByText('Daftar')).toBeNull();

    await fireEvent.changeText(view.getByPlaceholderText('nomor telepon atau alamat surel'), 'owner@kossobat.id');
    await fireEvent.changeText(view.getByPlaceholderText('••••••••'), 'secret123');
    await fireEvent.press(view.getByTestId('login-submit-button'));

    await waitFor(() => {
      expect(mockLoginApi).toHaveBeenCalledWith({
        identifier: 'owner@kossobat.id',
        password: 'secret123',
        role: 'pemilik',
      });
      expect(router.replace).toHaveBeenCalledWith('/owner-home');
    });
  });

  it('submits Penghuni login and navigates to /home', async () => {
    mockLoginApi.mockResolvedValueOnce({} as any);
    const view = await render(<LoginScreen />);

    await view.findByPlaceholderText('nomor telepon atau alamat surel');
    await fireEvent.changeText(view.getByPlaceholderText('nomor telepon atau alamat surel'), 'warga@kossobat.id');
    await fireEvent.changeText(view.getByPlaceholderText('••••••••'), 'password123');
    await fireEvent.press(view.getByTestId('login-submit-button'));

    await waitFor(() => {
      expect(mockLoginApi).toHaveBeenCalledWith({
        identifier: 'warga@kossobat.id',
        password: 'password123',
        role: 'penghuni',
      });
      expect(router.replace).toHaveBeenCalledWith('/home');
    });
  });

  it('sends password reset email when Lupa kata sandi? is pressed with a valid email', async () => {
    const view = await render(<LoginScreen />);

    await view.findByPlaceholderText('nomor telepon atau alamat surel');
    await fireEvent.changeText(view.getByPlaceholderText('nomor telepon atau alamat surel'), 'user@kossobat.id');
    await fireEvent.press(view.getByText('Lupa kata sandi?'));

    await waitFor(() => {
      expect(mockResetPasswordForEmail).toHaveBeenCalledWith('user@kossobat.id');
      expect(view.getByText(/Tautan pengaturan ulang kata sandi telah dikirim ke user@kossobat.id/)).toBeTruthy();
    });
  });
});
