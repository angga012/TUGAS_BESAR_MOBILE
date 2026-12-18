import { getSupabase } from '../src/services/supabase';
import {
  RESIDENT_PENDING_VERIFICATION_MESSAGE,
  RESIDENT_REJECTED_VERIFICATION_MESSAGE,
  approveResidentRegistration,
  deleteResidentAccount,
  loginApi,
  registerApi,
  vacateResidentRoom,
} from '../src/services/supabaseAuth';

jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;

describe('resident verification and account deletion', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_OWNER_EMAIL = 'pemilik@kossobat.com';
  });

  afterEach(() => {
    delete process.env.EXPO_PUBLIC_OWNER_EMAIL;
  });

  it('signs out newly registered residents even when Supabase returns a session', async () => {
    const signUp = jest.fn().mockResolvedValue({
      data: { user: { id: 'res-new' }, session: { access_token: 'tok-pending' } },
      error: null,
    });
    const signOut = jest.fn().mockResolvedValue({ error: null });
    const rpc = jest.fn().mockResolvedValue({
      data: { available: true, message: null },
      error: null,
    });
    mockGetSupabase.mockReturnValue({
      auth: { signUp, signOut },
      rpc,
    } as unknown as ReturnType<typeof getSupabase>);

    const result = await registerApi({
      email: 'baru@kos.id',
      password: 'password123',
      phone: '08123456789',
      name: 'Penghuni Baru',
      originAddress: 'Jl. Melati No. 5',
      role: 'penghuni',
      activityStatus: 'Mahasiswa',
      room: '2',
      floor: '1',
      boardingHouseName: 'KosSobat',
    });

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(result.hasSession).toBe(false);
    expect(result.requiresOwnerVerification).toBe(true);
  });

  it('blocks login for residents pending owner verification and signs them out', async () => {
    const signInWithPassword = jest.fn().mockResolvedValue({
      data: { user: { id: 'res-pending', email: 'pending@kos.id' }, session: { access_token: 'tok' } },
      error: null,
    });
    const signOut = jest.fn().mockResolvedValue({ error: null });
    const single = jest.fn().mockResolvedValue({
      data: { role: 'penghuni', verification_status: 'pending' },
      error: null,
    });
    const eq = jest.fn().mockReturnValue({ single });
    const select = jest.fn().mockReturnValue({ eq });
    mockGetSupabase.mockReturnValue({
      auth: { signInWithPassword, signOut },
      from: jest.fn(() => ({ select })),
    } as unknown as ReturnType<typeof getSupabase>);

    await expect(
      loginApi({ identifier: 'pending@kos.id', password: 'secret', role: 'penghuni' }),
    ).rejects.toThrow(RESIDENT_PENDING_VERIFICATION_MESSAGE);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('blocks login for rejected residents and signs them out', async () => {
    const signInWithPassword = jest.fn().mockResolvedValue({
      data: { user: { id: 'res-rej', email: 'rej@kos.id' }, session: { access_token: 'tok' } },
      error: null,
    });
    const signOut = jest.fn().mockResolvedValue({ error: null });
    const single = jest.fn().mockResolvedValue({
      data: { role: 'penghuni', verification_status: 'rejected' },
      error: null,
    });
    const eq = jest.fn().mockReturnValue({ single });
    const select = jest.fn().mockReturnValue({ eq });
    mockGetSupabase.mockReturnValue({
      auth: { signInWithPassword, signOut },
      from: jest.fn(() => ({ select })),
    } as unknown as ReturnType<typeof getSupabase>);

    await expect(
      loginApi({ identifier: 'rej@kos.id', password: 'secret', role: 'penghuni' }),
    ).rejects.toThrow(RESIDENT_REJECTED_VERIFICATION_MESSAGE);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('allows login for approved residents', async () => {
    const expectedSession = { access_token: 'tok-approved' };
    const signInWithPassword = jest.fn().mockResolvedValue({
      data: { user: { id: 'res-ok', email: 'ok@kos.id' }, session: expectedSession },
      error: null,
    });
    const signOut = jest.fn().mockResolvedValue({ error: null });
    const single = jest.fn().mockResolvedValue({
      data: { role: 'penghuni', verification_status: 'approved' },
      error: null,
    });
    const eq = jest.fn().mockReturnValue({ single });
    const select = jest.fn().mockReturnValue({ eq });
    mockGetSupabase.mockReturnValue({
      auth: { signInWithPassword, signOut },
      from: jest.fn(() => ({ select })),
    } as unknown as ReturnType<typeof getSupabase>);

    const session = await loginApi({ identifier: 'ok@kos.id', password: 'secret', role: 'penghuni' });
    expect(session).toBe(expectedSession);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('verifies owner session before approving, vacating, or deleting a resident account', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: { ok: true }, error: null });
    const usersMaybeSingle = jest.fn().mockResolvedValue({
      data: { id: 'owner-1', full_name: 'Pemilik Kos', role: 'pemilik', property_id: 'prop-1' },
      error: null,
    });
    const profilesMaybeSingle = jest.fn().mockResolvedValue({
      data: { name: 'Pemilik Kos', phone: '08123', role: 'pemilik' },
      error: null,
    });
    const from = jest.fn((table: string) => ({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          maybeSingle: table === 'users' ? usersMaybeSingle : profilesMaybeSingle,
        })),
      })),
    }));
    mockGetSupabase.mockReturnValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: 'owner-1', email: 'pemilik@kossobat.com', user_metadata: { role: 'pemilik' } } },
          error: null,
        }),
        signOut: jest.fn(),
      },
      from,
      rpc,
    } as unknown as ReturnType<typeof getSupabase>);

    await approveResidentRegistration('res-1', { room: '3', floor: '1' });
    expect(rpc).toHaveBeenCalledWith('approve_resident_registration', {
      p_resident_id: 'res-1',
      p_room: '3',
      p_floor: '1',
    });

    await vacateResidentRoom('res-1');
    expect(rpc).toHaveBeenCalledWith('vacate_resident_room', {
      p_resident_id: 'res-1',
    });

    await deleteResidentAccount('res-1');
    expect(rpc).toHaveBeenCalledWith('delete_resident_account', {
      p_resident_id: 'res-1',
    });
  });
});
