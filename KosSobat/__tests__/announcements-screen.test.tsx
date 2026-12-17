import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AnnouncementsScreen from '../src/app/announcements-live';
import { getSupabase } from '../src/services/supabase';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), canGoBack: jest.fn(() => false), replace: jest.fn() } }));
jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('../src/services/supabaseAuth', () => ({ isAllowedOwnerEmail: jest.fn(() => true) }));

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;

type QueryError = Error | { message: string; code?: string };
type QueryResult = { data: unknown; error: QueryError | null } | Promise<{ data: unknown; error: QueryError | null }>;

function setAnnouncementResults({
  role = 'penghuni',
  propertyId = 'property-1',
  results = [{ data: [], error: null }],
}: {
  role?: 'penghuni' | 'pemilik';
  propertyId?: string | null;
  results?: QueryResult[];
} = {}) {
  const profileQuery = {
    maybeSingle: jest.fn().mockResolvedValue({
      data: { role, property_id: propertyId },
      error: null,
    }),
  };
  const userSelect = jest.fn(() => ({
    eq: jest.fn(() => profileQuery),
  }));
  const selectCalls: jest.Mock[] = [];
  const orderCalls: jest.Mock[] = [];
  const insert = jest.fn().mockResolvedValue({ error: null });
  const updateSelect = jest.fn().mockResolvedValue({ data: [{ id: 'a-1' }], error: null });
  const updateEq = jest.fn(() => ({ select: updateSelect }));
  const update = jest.fn(() => ({ eq: updateEq }));
  const deleteSelect = jest.fn().mockResolvedValue({ data: [{ id: 'a-1' }], error: null });
  const deleteEq = jest.fn(() => ({ select: deleteSelect }));
  const deleteAnnouncement = jest.fn(() => ({ eq: deleteEq }));
  let requestIndex = 0;

  mockGetSupabase.mockReturnValue({
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: {
          user: {
            id: 'user-1',
            email: role === 'pemilik' ? 'owner@example.com' : 'resident@example.com',
          },
        },
        error: null,
      }),
    },
    from: jest.fn((table: string) => {
      if (table === 'users') return { select: userSelect };

      const result = results[Math.min(requestIndex++, results.length - 1)];
      const queryFilters = {
        is: jest.fn(() => result),
        or: jest.fn(() => result),
      };
      const order = jest.fn(() => queryFilters);
      const select = jest.fn(() => ({ order }));
      selectCalls.push(select);
      orderCalls.push(order);
      return { select, insert, update, delete: deleteAnnouncement };
    }),
  } as unknown as ReturnType<typeof getSupabase>);

  return { selectCalls, orderCalls, insert, update, updateEq, deleteAnnouncement, deleteEq };
}

describe('AnnouncementsScreen UI and async loading', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows loading state before the async request resolves', async () => {
    let resolveRequest!: (value: { data: unknown[]; error: null }) => void;
    const pending = new Promise<{ data: unknown[]; error: null }>((resolve) => {
      resolveRequest = resolve;
    });
    setAnnouncementResults({ results: [pending] });

    const view = await render(<AnnouncementsScreen />);
    expect(view.getByText(/Memuat pengumuman/)).toBeTruthy();

    resolveRequest({ data: [], error: null });
    expect(await view.findByText('Belum ada pengumuman')).toBeTruthy();
  });

  it('renders announcements returned by Supabase', async () => {
    const { selectCalls, orderCalls } = setAnnouncementResults({
      results: [{
        data: [{
          id: 'a-1',
          category: 'penting',
          title: 'Perbaikan air',
          content: 'Air mati jam 10',
          published_at: '2026-11-20T10:00:00Z',
          manager_note: 'Tampung air',
          property_id: 'property-1',
          created_by: 'user-1',
        }],
        error: null,
      }],
    });

    const view = await render(<AnnouncementsScreen />);

    expect(await view.findByText('Perbaikan air')).toBeTruthy();
    expect(view.getByText('Air mati jam 10')).toBeTruthy();
    expect(view.getByText('Catatan pengelola: Tampung air')).toBeTruthy();
    expect(view.queryByLabelText('Buat Pengumuman')).toBeNull();
    expect(selectCalls[0]).toHaveBeenCalledWith('id, category, title, content, published_at, manager_note, property_id, created_by');
    expect(orderCalls[0]).toHaveBeenCalledWith('published_at', { ascending: false });
  });

  it('shows retry UI when loading fails and retries on tap', async () => {
    setAnnouncementResults({
      results: [
        { data: null, error: new Error('Network unavailable') },
        { data: [], error: null },
      ],
    });

    const view = await render(<AnnouncementsScreen />);
    expect(await view.findByText('Network unavailable')).toBeTruthy();
    fireEvent.press(view.getByText('Coba lagi'));
    await waitFor(() => expect(view.getByText('Belum ada pengumuman')).toBeTruthy());
  });

  it('shows Supabase error messages instead of a generic load failure', async () => {
    setAnnouncementResults({
      results: [{ data: null, error: { message: 'column announcements.created_by does not exist', code: '42703' } }],
    });

    const view = await render(<AnnouncementsScreen />);

    expect(await view.findByText('column announcements.created_by does not exist')).toBeTruthy();
  });

  it('lets the owner compose and publish a categorized announcement', async () => {
    const { insert } = setAnnouncementResults({ role: 'pemilik' });
    const view = await render(<AnnouncementsScreen />);

    await fireEvent.press(await view.findByLabelText('Buat Pengumuman'));
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: Pengajian malam ini'), '  Pengajian  ');
    await fireEvent.changeText(view.getByPlaceholderText('Tulis informasi untuk penghuni kos...'), '  Mulai pukul 20.00  ');
    await fireEvent.press(view.getByText('AGENDA'));
    await fireEvent.press(view.getByText('Terbitkan'));

    await waitFor(() => {
      expect(insert).toHaveBeenCalledWith({
        property_id: 'property-1',
        category: 'agenda',
        title: 'Pengajian',
        content: 'Mulai pukul 20.00',
      });
    });
  });

  it('shows announcements to residents in read-only mode without create, edit, or delete buttons', async () => {
    setAnnouncementResults({
      role: 'penghuni',
      results: [{
        data: [{
          id: 'a-1',
          category: 'info',
          title: 'Info dari pemilik',
          content: 'Pembayaran sewa paling lambat tanggal 5',
          published_at: '2026-12-11T09:00:00Z',
          manager_note: null,
          property_id: 'property-1',
          created_by: 'owner-1',
        }],
        error: null,
      }],
    });
    const view = await render(<AnnouncementsScreen />);

    expect(await view.findByText('Info dari pemilik')).toBeTruthy();
    expect(view.queryByLabelText('Buat Pengumuman')).toBeNull();
    expect(view.queryByLabelText('Edit pengumuman')).toBeNull();
    expect(view.queryByLabelText('Hapus pengumuman')).toBeNull();
  });

  it('lets the owner delete an announcement after confirmation', async () => {
    const { deleteAnnouncement, deleteEq } = setAnnouncementResults({
      role: 'pemilik',
      results: [{
        data: [{
          id: 'a-1',
          category: 'info',
          title: 'Rapat penghuni',
          content: 'Besok pukul 19.00',
          published_at: '2026-12-11T09:00:00Z',
          manager_note: null,
          property_id: 'property-1',
          created_by: 'user-1',
        }],
        error: null,
      }],
    });
    const view = await render(<AnnouncementsScreen />);

    await fireEvent.press(await view.findByLabelText('Hapus pengumuman'));
    expect(view.getByText('Hapus pengumuman?')).toBeTruthy();
    await fireEvent.press(view.getByText('Hapus'));

    await waitFor(() => {
      expect(deleteAnnouncement).toHaveBeenCalledTimes(1);
      expect(deleteEq).toHaveBeenCalledWith('id', 'a-1');
      expect(view.queryByText('Rapat penghuni')).toBeNull();
    });
  });

  it('lets the owner delete any announcement in their property', async () => {
    setAnnouncementResults({
      role: 'pemilik',
      results: [{
        data: [{
          id: 'a-3',
          category: 'info',
          title: 'Pengumuman penghuni',
          content: 'Informasi bersama',
          published_at: '2026-12-11T09:00:00Z',
          manager_note: null,
          property_id: 'property-1',
          created_by: 'user-2',
        }],
        error: null,
      }],
    });
    const view = await render(<AnnouncementsScreen />);

    expect(await view.findByLabelText('Hapus pengumuman')).toBeTruthy();
  });

  it('falls back cleanly when created_by column is missing in Supabase', async () => {
    const { selectCalls } = setAnnouncementResults({
      role: 'penghuni',
      results: [
        { data: null, error: { message: 'column announcements.created_by does not exist', code: '42703' } },
        {
          data: [{
            id: 'a-1',
            category: 'penting',
            title: 'Info dari pemilik',
            content: 'Air normal kembali',
            published_at: '2026-12-17T10:00:00Z',
            manager_note: 'Terima kasih',
            property_id: 'property-1',
          }],
          error: null,
        },
      ],
    });

    const view = await render(<AnnouncementsScreen />);

    expect(await view.findByText('Info dari pemilik')).toBeTruthy();
    expect(view.getByText('Air normal kembali')).toBeTruthy();
    expect(selectCalls).toHaveLength(2);
    expect(selectCalls[1]).toHaveBeenCalledWith('id, category, title, content, published_at, manager_note, property_id');
  });

  it('lets the owner edit an announcement for residents', async () => {
    const { update, updateEq } = setAnnouncementResults({
      role: 'pemilik',
      results: [{
        data: [{
          id: 'a-1',
          category: 'info',
          title: 'Judul lama',
          content: 'Isi lama',
          published_at: '2026-12-17T10:00:00Z',
          manager_note: null,
          property_id: 'property-1',
          created_by: 'user-1',
        }],
        error: null,
      }],
    });

    const view = await render(<AnnouncementsScreen />);
    await fireEvent.press(await view.findByLabelText('Edit pengumuman'));
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: Pengajian malam ini'), 'Judul baru');
    await fireEvent.changeText(view.getByPlaceholderText('Tulis informasi untuk penghuni kos...'), 'Isi baru untuk penghuni');
    await fireEvent.changeText(view.getByPlaceholderText('Contoh: Hubungi pengelola jika ada kendala'), 'Mohon dibaca');
    await fireEvent.press(view.getByText('Simpan'));

    await waitFor(() => {
      expect(update).toHaveBeenCalledWith({
        category: 'info',
        title: 'Judul baru',
        content: 'Isi baru untuk penghuni',
        manager_note: 'Mohon dibaca',
      });
      expect(updateEq).toHaveBeenCalledWith('id', 'a-1');
    });
  });
});
