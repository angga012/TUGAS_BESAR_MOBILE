import { act, renderHook, waitFor } from '@testing-library/react-native';
import { getDashboardData } from '../src/services/kostService';
import { readOfflineCache, writeOfflineCache } from '../src/services/offlineStorage';
import { getSupabase } from '../src/services/supabase';
import { useKostDashboard } from '../src/hooks/useKostDashboard';
import type { DashboardData } from '../src/types/api';

jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../src/services/kostService', () => ({ getDashboardData: jest.fn() }));
jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('../src/services/offlineStorage', () => ({
  isNetworkError: jest.fn(),
  readOfflineCache: jest.fn(),
  writeOfflineCache: jest.fn(),
}));

const mockGetDashboardData = getDashboardData as jest.MockedFunction<typeof getDashboardData>;
const mockReadOfflineCache = readOfflineCache as jest.MockedFunction<typeof readOfflineCache>;
const mockWriteOfflineCache = writeOfflineCache as jest.MockedFunction<typeof writeOfflineCache>;
const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;

const cachedData: DashboardData = {
  penghuni: { id: 'resident-1', nama: 'Dina', kamar: 'B12', namaKos: 'Kos Melati' },
  tagihanTerkini: {
    id: 'invoice-1',
    periode: 'Desember 2026',
    total: 950000,
    jatuhTempo: '31 Desember 2026',
    sisaHari: 14,
    status: 'belum_bayar',
    keterangan: 'Sewa kamar',
  },
  pengumuman: [],
};

describe('useKostDashboard network state', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSupabase.mockReturnValue({
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: { session: { user: { id: 'resident-1' } } },
          error: null,
        }),
      },
    } as unknown as ReturnType<typeof getSupabase>);
    mockReadOfflineCache.mockResolvedValue({
      data: cachedData,
      savedAt: '2026-12-17T16:13:00.000Z',
    });
    mockWriteOfflineCache.mockResolvedValue();
  });

  it('does not report offline while cached data is being refreshed successfully', async () => {
    let finishRequest!: (data: DashboardData) => void;
    mockGetDashboardData.mockReturnValue(new Promise((resolve) => {
      finishRequest = resolve;
    }));

    const { result } = await renderHook(() => useKostDashboard());
    let request!: Promise<void>;
    await act(async () => {
      request = result.current.refetch();
    });
    await waitFor(() => expect(mockGetDashboardData).toHaveBeenCalled());

    expect(result.current.data).toEqual(cachedData);
    expect(result.current.isOffline).toBe(false);

    await act(async () => {
      finishRequest(cachedData);
      await request;
    });

    expect(result.current.isOffline).toBe(false);
  });
});
