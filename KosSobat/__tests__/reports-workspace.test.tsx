import { render } from '@testing-library/react-native';
import { ReportsWorkspace } from '../src/components/ReportsWorkspace';
import { getSupabase } from '../src/services/supabase';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), canGoBack: jest.fn(() => false), replace: jest.fn() } }));
jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
}));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('../src/services/notification', () => ({ notifyAppEvent: jest.fn() }));
jest.mock('../src/services/supabaseAuth', () => ({ isAllowedOwnerEmail: jest.fn(() => true) }));

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;

describe('ReportsWorkspace resident own reports', () => {
  beforeEach(() => jest.clearAllMocks());

  it('loads the resident own reports on the report history screen', async () => {
    const eqCalls: [string, unknown][] = [];
    const neqCalls: [string, unknown][] = [];
    const reportsResult = {
      data: [
        {
          id: 'rep-own-1',
          resident_id: 'res-1',
          property_id: 'prop-1',
          title: 'Lampu kamar redup',
          description: 'Lampu utama berkedip',
          status: 'baru',
          created_at: '2026-12-17T12:00:00Z',
          attachment_path: null,
        },
      ],
      error: null,
    };

    const reportsQuery: any = {};
    reportsQuery.select = jest.fn(() => reportsQuery);
    reportsQuery.order = jest.fn(() => reportsQuery);
    reportsQuery.eq = jest.fn((col: string, val: unknown) => {
      eqCalls.push([col, val]);
      return reportsQuery;
    });
    reportsQuery.neq = jest.fn((col: string, val: unknown) => {
      neqCalls.push([col, val]);
      return reportsQuery;
    });
    reportsQuery.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(reportsResult).then(resolve, reject);

    const userSingle = jest.fn().mockResolvedValue({ data: { property_id: 'prop-1' }, error: null });
    const userEq = jest.fn(() => ({ single: userSingle }));
    const userSelect = jest.fn(() => ({ eq: userEq }));

    mockGetSupabase.mockReturnValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'res-1' } }, error: null }),
      },
      from: jest.fn((table: string) => {
        if (table === 'users') return { select: userSelect };
        return reportsQuery;
      }),
    } as unknown as ReturnType<typeof getSupabase>);

    const view = await render(<ReportsWorkspace role="penghuni" />);

    expect(await view.findByText('Lampu kamar redup')).toBeTruthy();
    expect(neqCalls).toEqual([]);
    expect(eqCalls).toContainEqual(['property_id', 'prop-1']);
    expect(eqCalls).toContainEqual(['resident_id', 'res-1']);
  });
});
