import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  countUnreadNotifications,
  fetchNotificationFeed,
  getLastSeenNotificationAt,
  markNotificationsAsSeen,
  subscribeNotificationsSeen,
} from '../src/services/notificationFeed';
import { getSupabase } from '../src/services/supabase';

jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('../src/services/supabaseAuth', () => ({ isAllowedOwnerEmail: jest.fn(() => true) }));

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;

function makeQuery(result: unknown) {
  const builder: any = {};
  for (const method of ['select', 'eq', 'neq', 'in', 'or', 'is', 'ilike', 'order', 'limit']) {
    builder[method] = jest.fn(() => builder);
  }
  builder.single = jest.fn().mockResolvedValue(result);
  builder.maybeSingle = jest.fn().mockResolvedValue(result);
  builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return builder;
}

describe('notificationFeed sorting, filtering, and unread badges', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
  });

  it('returns only damage reports and payment confirmations sorted newest first for owner', async () => {
    mockGetSupabase.mockReturnValue({
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: { session: { user: { id: 'owner-1', email: 'pemilik@kossobat.com' } } },
        }),
      },
      from: jest.fn((table: string) => {
        if (table === 'users') {
          return makeQuery({ data: { role: 'pemilik', property_id: 'prop-1' }, error: null });
        }
        if (table === 'resident_details') {
          return makeQuery({ data: [{ id: 'res-1', full_name: 'Angga' }], error: null });
        }
        if (table === 'maintenance_reports') {
          return makeQuery({
            data: [
              {
                id: 'rep-old',
                resident_id: 'res-1',
                title: 'Pintu seret',
                description: 'Kamar 1',
                created_at: '2026-12-17T08:00:00Z',
              },
              {
                id: 'rep-new',
                resident_id: 'res-1',
                title: 'Keran bocor',
                description: 'Kamar mandi',
                created_at: '2026-12-17T12:00:00Z',
              },
            ],
            error: null,
          });
        }
        if (table === 'invoices') {
          return makeQuery({
            data: [{ id: 'inv-1', period: 'Desember 2026' }],
            error: null,
          });
        }
        if (table === 'payment_confirmations') {
          return makeQuery({
            data: [
              {
                id: 'conf-mid',
                invoice_id: 'inv-1',
                resident_id: 'res-1',
                submitted_at: '2026-12-17T10:00:00Z',
              },
              {
                id: 'conf-newest',
                invoice_id: 'inv-1',
                resident_id: 'res-1',
                submitted_at: '2026-12-17T14:00:00Z',
              },
            ],
            error: null,
          });
        }
        return makeQuery({ data: [], error: null });
      }),
    } as unknown as ReturnType<typeof getSupabase>);

    const feed = await fetchNotificationFeed();

    expect(feed.isOwner).toBe(true);
    expect(feed.ownerNotices.every((item) => item.kind === 'laporan' || item.kind === 'pembayaran')).toBe(true);
    expect(feed.ownerNotices.map((item) => item.id)).toEqual([
      'payment-conf-newest',
      'report-rep-new',
      'payment-conf-mid',
      'report-rep-old',
    ]);
  });

  it('includes both self and other resident reports, status updates, and announcements sorted newest first for residents', async () => {
    const reportsBuilders: any[] = [];
    mockGetSupabase.mockReturnValue({
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: { session: { user: { id: 'res-1', email: 'angga@kos.id' } } },
        }),
      },
      from: jest.fn((table: string) => {
        if (table === 'users') {
          return makeQuery({ data: { role: 'penghuni', property_id: 'prop-1' }, error: null });
        }
        if (table === 'announcements') {
          return makeQuery({
            data: [
              {
                id: 'ann-1',
                category: 'info',
                title: 'Kerja bakti',
                content: 'Minggu pagi',
                published_at: '2026-12-17T07:00:00Z',
                updated_at: '2026-12-17T13:00:00Z',
                manager_note: null,
              },
            ],
            error: null,
          });
        }
        if (table === 'maintenance_reports') {
          const builder = makeQuery({
            data: [
              {
                id: 'rep-own-updated',
                resident_id: 'res-1',
                title: 'Lampu kamar mati',
                description: 'Lampu utama mati',
                status: 'diproses',
                created_at: '2026-12-17T06:00:00Z',
                updated_at: '2026-12-17T15:00:00Z',
              },
              {
                id: 'rep-own-new',
                resident_id: 'res-1',
                title: 'Kunci lemari',
                description: 'Agak macet',
                status: 'baru',
                created_at: '2026-12-17T11:00:00Z',
                updated_at: '2026-12-17T11:00:00Z',
              },
              {
                id: 'rep-other-done',
                resident_id: 'res-2',
                title: 'Keran bocor',
                description: 'Kamar mandi lantai 2',
                status: 'selesai',
                created_at: '2026-12-17T05:00:00Z',
                updated_at: '2026-12-17T14:00:00Z',
              },
            ],
            error: null,
          });
          reportsBuilders.push(builder);
          return builder;
        }
        return makeQuery({ data: [], error: null });
      }),
    } as unknown as ReturnType<typeof getSupabase>);

    const feed = await fetchNotificationFeed();

    expect(feed.isOwner).toBe(false);
    expect(reportsBuilders[0].neq).not.toHaveBeenCalled();
    expect(reportsBuilders[0].select).toHaveBeenCalledWith(
      'id, resident_id, title, description, status, created_at, updated_at',
    );
    expect(feed.residentItems.map((item) => item.id)).toEqual([
      'report-rep-own-updated-diproses',
      'report-rep-other-done-selesai',
      'announcement-ann-1-2026-12-17T13:00:00Z',
      'report-rep-own-new-baru',
    ]);
  });

  it('creates a fresh resident notification when the owner updates an invoice status', async () => {
    mockGetSupabase.mockReturnValue({
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: { session: { user: { id: 'res-1', email: 'angga@kos.id' } } },
        }),
      },
      from: jest.fn((table: string) => {
        if (table === 'users') {
          return makeQuery({ data: { role: 'penghuni', property_id: 'prop-1' }, error: null });
        }
        if (table === 'invoices') {
          return makeQuery({
            data: [{
              id: 'invoice-1',
              period: 'Desember 2026',
              total: 800000,
              status: 'paid',
              created_at: '2026-12-01T10:00:00Z',
              updated_at: '2026-12-18T16:20:00Z',
            }],
            error: null,
          });
        }
        return makeQuery({ data: [], error: null });
      }),
    } as unknown as ReturnType<typeof getSupabase>);

    const feed = await fetchNotificationFeed();
    const paymentNotice = feed.residentItems.find((item) => item.id.startsWith('invoice-invoice-1-'));

    expect(paymentNotice).toMatchObject({
      kind: 'tagihan',
      title: 'Pembayaran Dikonfirmasi: Desember 2026',
      created_at: '2026-12-18T16:20:00Z',
    });
    expect(feed.latestTimestamp).toBe(Date.parse('2026-12-18T16:20:00Z'));
  });

  it('tracks unread badge counts, clears when read, and reappears only when a newer notification arrives', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeNotificationsSeen(listener);

    const initialTimestamps = ['2026-12-17T10:00:00Z', '2026-12-17T12:00:00Z'];
    expect(countUnreadNotifications(initialTimestamps, await getLastSeenNotificationAt('user-1'))).toBe(2);

    const latestSeen = Date.parse('2026-12-17T12:00:00Z');
    await markNotificationsAsSeen('user-1', latestSeen);

    expect(listener).toHaveBeenCalledWith('user-1', latestSeen);
    expect(countUnreadNotifications(initialTimestamps, await getLastSeenNotificationAt('user-1'))).toBe(0);

    const withNewNotification = ['2026-12-17T12:00:05Z', ...initialTimestamps];
    expect(countUnreadNotifications(withNewNotification, await getLastSeenNotificationAt('user-1'))).toBe(1);

    unsubscribe();
  });
});
