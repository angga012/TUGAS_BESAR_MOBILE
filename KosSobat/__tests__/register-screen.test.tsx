/* eslint-disable @typescript-eslint/no-require-imports */
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import React from 'react';
import RegisterScreen, {
  formatAddressParts,
  validateOriginAddress,
} from '../src/app/register';
import { registerApi } from '../src/services/supabaseAuth';

jest.mock('expo-router', () => ({
  router: {
    canGoBack: jest.fn(() => false),
    back: jest.fn(),
    replace: jest.fn(),
    push: jest.fn(),
  },
}));

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: any) => <View {...props}>{children}</View>,
    useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
  };
});

jest.mock('lucide-react-native', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const icon = (name: string) => function MockIcon() {
    return <Text accessibilityLabel={name} />;
  };
  return {
    ArrowLeft: icon('ArrowLeft'),
    Briefcase: icon('Briefcase'),
    Building2: icon('Building2'),
    Check: icon('Check'),
    Eye: icon('Eye'),
    EyeOff: icon('EyeOff'),
    Lock: icon('Lock'),
    Mail: icon('Mail'),
    MapPin: icon('MapPin'),
    ShieldCheck: icon('ShieldCheck'),
    Smartphone: icon('Smartphone'),
    User: icon('User'),
    UserPlus: icon('UserPlus'),
    Zap: icon('Zap'),
  };
});

jest.mock('../src/services/supabaseAuth', () => ({
  registerApi: jest.fn(),
}));

const mockRegisterApi = registerApi as jest.MockedFunction<typeof registerApi>;

describe('Alamat Asal helpers', () => {
  it('formats complete origin address cleanly and removes extra spaces or double commas', () => {
    const formatted = formatAddressParts({
      street: '  Jl.   Pasangrahan   No. 12,,  ',
      rt: '002',
      rw: '003',
      village: '  Pasangrahan , ',
      district: 'Kec.   Ujungberung ',
      city: 'Kota   Bandung ',
      province: ' Jawa   Barat ',
      postalCode: '40617',
    });

    expect(formatted).toBe(
      'Jl. Pasangrahan No. 12, RT 002/RW 003, Pasangrahan, Kec. Ujungberung, Kota Bandung, Jawa Barat, 40617',
    );
  });

  it('omits postal code when empty and validates required fields', () => {
    const formatted = formatAddressParts({
      street: 'Jl. Mawar No. 5',
      rt: '001',
      rw: '004',
      village: 'Tlogomas',
      district: 'Lowokwaru',
      city: 'Kota Malang',
      province: 'Jawa Timur',
    });

    expect(formatted).toBe(
      'Jl. Mawar No. 5, RT 001/RW 004, Tlogomas, Kec. Lowokwaru, Kota Malang, Jawa Timur',
    );

    expect(
      validateOriginAddress({
        street: '',
        rt: '001',
        rw: '',
        village: 'Tlogomas',
        district: 'Lowokwaru',
        city: 'Kota Malang',
        province: 'Jawa Timur',
      }),
    ).toBe('Alamat asal wajib dilengkapi: Jalan / No. Rumah, RW.');

    expect(
      validateOriginAddress({
        street: 'Jl. Mawar No. 5',
        rt: '001',
        rw: '004',
        village: 'Tlogomas',
        district: 'Lowokwaru',
        city: 'Kota Malang',
        province: 'Jawa Timur',
        postalCode: '123',
      }),
    ).toBe('Kode pos harus terdiri dari 5 digit angka.');
  });
});

describe('RegisterScreen Alamat Asal UI & validation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders structured Alamat Asal fields', async () => {
    const view = await render(<RegisterScreen />);

    expect(view.getByText('Daftar,\nAkun Penghuni!')).toBeTruthy();
    expect(view.getByText(/Kata Sandi Baru/)).toBeTruthy();
    expect(view.getByText(/Pekerjaan/)).toBeTruthy();
    expect(view.getByPlaceholderText('Tulis pekerjaan Anda')).toBeTruthy();
    expect(view.getByText(/Instansi \/ Keterangan/)).toBeTruthy();
    expect(view.getAllByText('(Opsional)').length).toBeGreaterThan(0);

    expect(view.getByText('Alamat Asal')).toBeTruthy();
    expect(view.getByPlaceholderText('Contoh: Jl. Pasangrahan No. 12')).toBeTruthy();
    expect(view.getByPlaceholderText('Contoh: 002')).toBeTruthy();
    expect(view.getByPlaceholderText('Contoh: 003')).toBeTruthy();
    expect(view.getByPlaceholderText('Contoh: Desa / Kelurahan')).toBeTruthy();
    expect(view.getByPlaceholderText('Contoh: Kecamatan')).toBeTruthy();
    expect(view.getByPlaceholderText('Contoh: Kabupaten / Kota')).toBeTruthy();
    expect(view.getByPlaceholderText('Provinsi, misal: Jawa Timur')).toBeTruthy();
    expect(view.getByPlaceholderText('Contoh: 65141')).toBeTruthy();
  });

  it('validates required Alamat Asal fields before submitting and sends the formatted origin address', async () => {
    mockRegisterApi.mockResolvedValueOnce({ user: { id: 'u1' } as any, hasSession: false });
    const view = await render(<RegisterScreen />);

    await fireEvent.changeText(view.getByPlaceholderText('Nama Lengkap'), 'Siti Aminah');
    await fireEvent.changeText(view.getByPlaceholderText('0812-XXXX-XXXX'), '081234567890');
    await fireEvent.changeText(view.getByPlaceholderText('nama@email.com'), 'siti@kossobat.id');
    await fireEvent.changeText(view.getByPlaceholderText('Tulis pekerjaan Anda'), 'Mahasiswa');
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: 4'), '4');
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: 2'), '2');
    await fireEvent.changeText(view.getByPlaceholderText('Minimal 8 karakter'), 'password123');
    await fireEvent.changeText(view.getByPlaceholderText('Ulangi kata sandi baru'), 'password123');

    // Attempt submit without filling Alamat Asal
    await fireEvent.press(view.getByText('Daftar ➔'));
    expect(await view.findByText(/Alamat asal wajib dilengkapi/)).toBeTruthy();
    expect(mockRegisterApi).not.toHaveBeenCalled();

    // Fill structured Alamat Asal fields
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: Jl. Pasangrahan No. 12'), 'Jl.  Pasangrahan No. 12,,');
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: 002'), '002');
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: 003'), '003');
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: Desa / Kelurahan'), 'Pasangrahan');
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: Kecamatan'), 'Ujungberung');
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: Kabupaten / Kota'), 'Kota Bandung');
    await fireEvent.changeText(view.getByPlaceholderText('Provinsi, misal: Jawa Timur'), 'Jawa Barat');
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: 65141'), '40617');

    // Check terms checkbox
    await fireEvent.press(view.getByText(/Saya menyetujui/));
    await fireEvent.press(view.getByText('Daftar ➔'));

    await waitFor(() => {
      expect(mockRegisterApi).toHaveBeenCalledWith(
        expect.objectContaining({
          originAddress: 'Jl. Pasangrahan No. 12, RT 002/RW 003, Pasangrahan, Kec. Ujungberung, Kota Bandung, Jawa Barat, 40617',
          activityStatus: 'Mahasiswa',
        }),
      );
      expect(mockRegisterApi.mock.calls[0][0].institution).toBeUndefined();
      expect(mockRegisterApi.mock.calls[0][0]).not.toHaveProperty('propertyAddress');
      expect(mockRegisterApi.mock.calls[0][0]).not.toHaveProperty('kosAddress');
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/',
        params: { role: 'penghuni', registered: '1' },
      });
    });
  });
});
