import { fireEvent, render, waitFor } from '@testing-library/react-native';
import OwnerRoomsScreen from '../src/app/owner-rooms-live';
import {
  approveResidentRegistration,
  deleteResidentAccount,
  vacateResidentRoom,
  verifySingleOwnerSession,
} from '../src/services/supabaseAuth';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    canGoBack: jest.fn(() => false),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));
jest.mock('lucide-react-native', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const icon = (name: string) => function MockIcon() { return <Text>{name}</Text>; };
  return {
    ArrowLeft: icon('ArrowLeft'),
    CheckCircle2: icon('CheckCircle2'),
    Clock3: icon('Clock3'),
    Home: icon('Home'),
    Mail: icon('Mail'),
    MapPin: icon('MapPin'),
    MessageSquare: icon('MessageSquare'),
    Pencil: icon('Pencil'),
    Phone: icon('Phone'),
    RefreshCw: icon('RefreshCw'),
    Search: icon('Search'),
    Trash2: icon('Trash2'),
    User: icon('User'),
    X: icon('X'),
  };
});
jest.mock('../src/hooks/useUnreadMessages', () => ({
  useUnreadMessages: () => ({ unreadCount: 0 }),
}));
jest.mock('../src/services/supabaseAuth', () => {
  const actual = jest.requireActual('../src/services/supabaseAuth');
  return {
    ...actual,
    verifySingleOwnerSession: jest.fn(),
    approveResidentRegistration: jest.fn(),
    vacateResidentRoom: jest.fn(),
    deleteResidentAccount: jest.fn(),
  };
});

const mockVerifySingleOwnerSession = verifySingleOwnerSession as jest.MockedFunction<typeof verifySingleOwnerSession>;
const mockApproveResidentRegistration = approveResidentRegistration as jest.MockedFunction<typeof approveResidentRegistration>;
const mockVacateResidentRoom = vacateResidentRoom as jest.MockedFunction<typeof vacateResidentRoom>;
const mockDeleteResidentAccount = deleteResidentAccount as jest.MockedFunction<typeof deleteResidentAccount>;

describe('OwnerRoomsScreen resident verification and move-out deletion', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApproveResidentRegistration.mockResolvedValue({
      id: 'res-pending',
      verification_status: 'approved',
      room: '2',
      floor: '1',
    });
    mockVacateResidentRoom.mockResolvedValue({ vacated: true, id: 'res-active' });
    mockDeleteResidentAccount.mockResolvedValue({ deleted: true, id: 'res-active' });

    const residents = [
      {
        id: 'res-active',
        full_name: 'Angga Aktif',
        email: 'angga@kos.id',
        phone: '0812345',
        origin_address: 'Bandung',
        room: '1',
        floor: '1',
        requested_room: null,
        requested_floor: null,
        verification_status: 'approved',
        activity_status: 'Mahasiswa',
        institution: 'ITB',
      },
      {
        id: 'res-pending',
        full_name: 'Budi Pendaftar',
        email: 'budi@kos.id',
        phone: '0898765',
        origin_address: 'Surabaya',
        room: null,
        floor: null,
        requested_room: '2',
        requested_floor: '1',
        verification_status: 'pending',
        activity_status: 'Karyawan',
        institution: 'PT Maju',
      },
    ];

    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'properties') {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                order: jest.fn(() => ({
                  limit: jest.fn(() => ({
                    maybeSingle: jest.fn().mockResolvedValue({
                      data: { id: 'prop-1', name: 'Kos Mawar', room_count: 5, floor_count: 2 },
                      error: null,
                    }),
                  })),
                })),
              })),
            })),
          };
        }
        return {
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              order: jest.fn().mockResolvedValue({ data: residents, error: null }),
            })),
          })),
        };
      }),
    };

    mockVerifySingleOwnerSession.mockResolvedValue({
      supabase: supabase as any,
      user: { id: 'owner-1', email: 'pemilik@kossobat.com' } as any,
      ownerName: 'Pemilik Kos',
      ownerPhone: '08111',
      propertyId: 'prop-1',
    });
  });

  it('shows pending residents separately, approves into room, and deletes moved-out resident freeing their room', async () => {
    const view = await render(<OwnerRoomsScreen />);

    await waitFor(() => expect(view.getByText('Menunggu verifikasi (1)')).toBeTruthy());
    expect(view.getByText('Daftar penghuni (1)')).toBeTruthy();
    expect(view.getByText('4 / 5')).toBeTruthy();

    await fireEvent.press(view.getByLabelText('Verifikasi dan terima Budi Pendaftar'));
    await waitFor(() => expect(view.getByText('Verifikasi & Tetapkan Kamar')).toBeTruthy());
    await fireEvent.press(view.getAllByText('Verifikasi & Terima')[1]);

    await waitFor(() =>
      expect(mockApproveResidentRegistration).toHaveBeenCalledWith('res-pending', {
        room: '2',
        floor: '1',
      }),
    );
    await waitFor(() => expect(view.getByText('Daftar penghuni (2)')).toBeTruthy());
    expect(view.getByText('3 / 5')).toBeTruthy();

    await fireEvent.press(view.getByLabelText('Keluarkan atau hapus akun Angga Aktif'));
    await waitFor(() => expect(view.getByText('Penghuni Keluar / Hapus Akun?')).toBeTruthy());
    await fireEvent.press(view.getByText('Hapus Akun'));

    await waitFor(() => expect(mockDeleteResidentAccount).toHaveBeenCalledWith('res-active'));
    await waitFor(() => expect(view.getByText('Daftar penghuni (1)')).toBeTruthy());
    expect(view.queryByText('Angga Aktif')).toBeNull();
    expect(view.getByText('4 / 5')).toBeTruthy();
  });
});
