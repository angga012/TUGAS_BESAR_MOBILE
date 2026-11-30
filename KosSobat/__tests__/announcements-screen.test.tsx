import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AnnouncementsScreen from '../src/app/announcements-live';
import { getSupabase } from '../src/services/supabase';

jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;

function setAnnouncementResult(result: { data: unknown; error: Error | null }) {
  const order = jest.fn().mockResolvedValue(result);
  const select = jest.fn(() => ({ order }));
  mockGetSupabase.mockReturnValue({
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }) },
    from: jest.fn(() => ({ select })),
  } as unknown as ReturnType<typeof getSupabase>);
  return { select, order };
}

describe('AnnouncementsScreen UI and async loading', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows loading state before the async request resolves', async () => {
    let resolveRequest!: (value: { data: unknown[]; error: null }) => void;
    const pending = new Promise<{ data: unknown[]; error: null }>((resolve) => { resolveRequest = resolve; });
    const order = jest.fn(() => pending);
    const select = jest.fn(() => ({ order }));
    mockGetSupabase.mockReturnValue({
      auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }) },
      from: jest.fn(() => ({ select })),
    } as unknown as ReturnType<typeof getSupabase>);

    const view = await render(<AnnouncementsScreen />);
    expect(view.getByText(/Memuat pengumuman/)).toBeTruthy();

    resolveRequest({ data: [], error: null });
    expect(await view.findByText('Belum ada notifikasi')).toBeTruthy();
  });

  it('renders announcements returned by Supabase', async () => {
    const { select, order } = setAnnouncementResult({
      data: [{ id: 'a-1', category: 'penting', title: 'Perbaikan air', content: 'Air mati jam 10', published_at: '2026-11-20T10:00:00Z', manager_note: 'Tampung air' }],
      error: null,
    });

    const view = await render(<AnnouncementsScreen />);

    expect(await view.findByText('Perbaikan air')).toBeTruthy();
    expect(view.getByText('Air mati jam 10')).toBeTruthy();
    expect(view.getByText('Catatan pengelola: Tampung air')).toBeTruthy();
    expect(select).toHaveBeenCalledWith('id, category, title, content, published_at, manager_note');
    expect(order).toHaveBeenCalledWith('published_at', { ascending: false });
  });

  it('shows retry UI when the async request fails and retries on tap', async () => {
    const firstOrder = jest.fn().mockResolvedValue({ data: null, error: new Error('Network unavailable') });
    const retryOrder = jest.fn().mockResolvedValue({ data: [], error: null });
    mockGetSupabase.mockReturnValue({
      auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }) },
      from: jest.fn()
        .mockReturnValueOnce({ select: jest.fn(() => ({ order: firstOrder })) })
        .mockReturnValueOnce({ select: jest.fn(() => ({ order: retryOrder })) }),
    } as unknown as ReturnType<typeof getSupabase>);

    const view = await render(<AnnouncementsScreen />);
    expect(await view.findByText('Network unavailable')).toBeTruthy();
    fireEvent.press(view.getByText('Coba lagi'));
    await waitFor(() => expect(view.getByText('Belum ada notifikasi')).toBeTruthy());
  });
});
