import {
  explainSignupError,
  loginApi,
  registerApi,
  SIGNUP_DATABASE_ERROR_MESSAGE,
  verifySingleOwnerSession,
} from '../src/services/supabaseAuth';
import { getSupabase } from '../src/services/supabase';

jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;

describe('single owner auth and resident registration API', () => {
  const originalOwnerEmail = process.env.EXPO_PUBLIC_OWNER_EMAIL;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.EXPO_PUBLIC_OWNER_EMAIL;
  });

  afterAll(() => {
    if (originalOwnerEmail !== undefined) {
      process.env.EXPO_PUBLIC_OWNER_EMAIL = originalOwnerEmail;
    } else {
      delete process.env.EXPO_PUBLIC_OWNER_EMAIL;
    }
  });

  it('blocks owner registration because only 1 predetermined owner account is allowed', async () => {
    const signUp = jest.fn();
    mockGetSupabase.mockReturnValue({ auth: { signUp } } as unknown as ReturnType<typeof getSupabase>);

    await expect(
      registerApi({
        email: 'owner@example.com',
        password: 'secure-password',
        phone: '+62 812-3456-7890',
        name: 'Pemilik Kos',
        role: 'pemilik',
        boardingHouseName: 'Kos Melati',
        propertyAddress: 'Jl. Melati 1',
        propertyType: 'putri',
        roomCount: 12,
        floorCount: 3,
      }),
    ).rejects.toThrow('Pendaftaran pemilik dinonaktifkan');

    expect(signUp).not.toHaveBeenCalled();
  });

  it('includes required resident address and room assignment in signup metadata', async () => {
    const signUp = jest.fn().mockResolvedValue({
      data: { user: { id: 'resident-1' }, session: null },
      error: null,
    });
    mockGetSupabase.mockReturnValue({ auth: { signUp } } as unknown as ReturnType<typeof getSupabase>);

    await registerApi({
      email: 'resident@example.com',
      password: 'secure-password',
      phone: '+62 812-3456-7890',
      name: 'Dina Penghuni',
      originAddress: 'Jl. Mawar 10, Kota Malang',
      role: 'penghuni',
      activityStatus: 'mahasiswa',
      institution: 'Universitas Malang - DKV',
      boardingHouseName: 'Kos Melati',
      room: '4',
      floor: '2',
    });

    expect(signUp).toHaveBeenCalledWith(expect.objectContaining({
      options: { data: expect.objectContaining({
        role: 'penghuni',
        origin_address: 'Jl. Mawar 10, Kota Malang',
        property_address: null,
        kos_address: null,
        boarding_house_name: 'Kos Melati',
        room: '4',
        floor: '2',
      }) },
    }));
  });

  it('rejects resident registration with a clear message when the room is already occupied', async () => {
    const signUp = jest.fn();
    const rpc = jest.fn().mockResolvedValue({
      data: { available: false, message: 'Kamar 4 lantai 2 sudah ditempati. Pilih kamar lain.' },
      error: null,
    });
    mockGetSupabase.mockReturnValue({ auth: { signUp }, rpc } as unknown as ReturnType<typeof getSupabase>);

    await expect(
      registerApi({
        email: 'resident@example.com',
        password: 'secure-password',
        phone: '081234567890',
        name: 'Dina Penghuni',
        originAddress: 'Jl. Mawar 10, Kota Malang',
        role: 'penghuni',
        activityStatus: 'Mahasiswa',
        boardingHouseName: 'Kos Melati',
        room: '4',
        floor: '2',
      }),
    ).rejects.toThrow('Kamar 4 lantai 2 sudah ditempati');

    expect(rpc).toHaveBeenCalledWith('check_resident_room_availability', {
      p_boarding_house_name: 'Kos Melati',
      p_room: '4',
      p_floor: '2',
    });
    expect(signUp).not.toHaveBeenCalled();
  });

  it('continues to auth signup when the room preflight reports the room as available', async () => {
    const signUp = jest.fn().mockResolvedValue({
      data: { user: { id: 'resident-1' }, session: null },
      error: null,
    });
    const rpc = jest.fn().mockResolvedValue({
      data: { available: true, message: null },
      error: null,
    });
    mockGetSupabase.mockReturnValue({ auth: { signUp }, rpc } as unknown as ReturnType<typeof getSupabase>);

    await registerApi({
      email: 'resident@example.com',
      password: 'secure-password',
      phone: '081234567890',
      name: 'Dina Penghuni',
      originAddress: 'Jl. Mawar 10, Kota Malang',
      role: 'penghuni',
      activityStatus: 'Mahasiswa',
      boardingHouseName: 'Kos Melati',
      room: '5',
      floor: '2',
    });

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(signUp).toHaveBeenCalledTimes(1);
  });

  it('maps the generic Supabase database error to an actionable message', async () => {
    const signUp = jest.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Database error saving new user' },
    });
    mockGetSupabase.mockReturnValue({ auth: { signUp } } as unknown as ReturnType<typeof getSupabase>);

    await expect(
      registerApi({
        email: 'resident@example.com',
        password: 'secure-password',
        phone: '081234567890',
        name: 'Dina Penghuni',
        originAddress: 'Jl. Mawar 10, Kota Malang',
        role: 'penghuni',
        activityStatus: 'Mahasiswa',
        room: '4',
        floor: '2',
      }),
    ).rejects.toThrow(SIGNUP_DATABASE_ERROR_MESSAGE);

    expect(explainSignupError('Database error saving new user')).toBe(SIGNUP_DATABASE_ERROR_MESSAGE);
    expect(explainSignupError('User already registered')).toBe('User already registered');
  });

  it('restricts owner login to the configured single owner email when set', async () => {
    process.env.EXPO_PUBLIC_OWNER_EMAIL = 'pemilik.utama@kossobat.id';
    const signOut = jest.fn().mockResolvedValue({ error: null });
    const signInWithPassword = jest.fn().mockResolvedValue({
      data: { user: { id: 'owner-2', email: 'pemilik.lain@kossobat.id' }, session: { access_token: 'tok' } },
      error: null,
    });
    const single = jest.fn().mockResolvedValue({ data: { role: 'pemilik' }, error: null });
    const eq = jest.fn(() => ({ single }));
    const select = jest.fn(() => ({ eq }));
    mockGetSupabase.mockReturnValue({
      auth: { signInWithPassword, signOut },
      from: jest.fn(() => ({ select })),
    } as unknown as ReturnType<typeof getSupabase>);

    await expect(
      loginApi({ identifier: 'pemilik.lain@kossobat.id', password: 'secret', role: 'pemilik' }),
    ).rejects.toThrow('Hanya 1 akun pemilik yang telah ditentukan');
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('loads the single owner profile from verified session', async () => {
    process.env.EXPO_PUBLIC_OWNER_EMAIL = 'pemilik.utama@kossobat.id';
    const getUser = jest.fn().mockResolvedValue({
      data: { user: { id: 'owner-1', email: 'pemilik.utama@kossobat.id', user_metadata: {} } },
      error: null,
    });
    const usersMaybeSingle = jest.fn().mockResolvedValue({
      data: { id: 'owner-1', full_name: 'Budi Pemilik', role: 'pemilik', property_id: 'prop-1' },
      error: null,
    });
    const profilesMaybeSingle = jest.fn().mockResolvedValue({
      data: { name: 'Budi Pemilik', phone: '08123456789', role: 'pemilik' },
      error: null,
    });
    const from = jest.fn((table: string) => ({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          maybeSingle: table === 'users' ? usersMaybeSingle : profilesMaybeSingle,
        })),
      })),
    }));
    mockGetSupabase.mockReturnValue({ auth: { getUser }, from } as unknown as ReturnType<typeof getSupabase>);

    const session = await verifySingleOwnerSession();
    expect(session.ownerName).toBe('Budi Pemilik');
    expect(session.ownerPhone).toBe('08123456789');
    expect(session.propertyId).toBe('prop-1');
  });
});
