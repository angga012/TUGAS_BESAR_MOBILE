import React, { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import { useNotificationFeed } from '../src/hooks/useNotificationFeed';
import { fetchNotificationFeed, markNotificationsAsSeen } from '../src/services/notificationFeed';
import { getSupabase } from '../src/services/supabase';

const mockUseEffect = useEffect;

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => {
    mockUseEffect(() => effect(), [effect]);
  },
}));
jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('../src/services/notificationFeed', () => {
  const actual = jest.requireActual('../src/services/notificationFeed');
  return {
    ...actual,
    fetchNotificationFeed: jest.fn(),
  };
});

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;
const mockFetchFeed = fetchNotificationFeed as jest.MockedFunction<typeof fetchNotificationFeed>;

function BadgeProbe() {
  const { unreadCount, ownerNotices } = useNotificationFeed({ markSeenOnFocus: false });
  return React.createElement(Text, { testID: 'probe' }, `${unreadCount}:${ownerNotices[0]?.id ?? 'none'}`);
}

describe('useNotificationFeed realtime and badge sync', () => {
  let changeHandlers: Record<string, () => void> = {};

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    changeHandlers = {};

    const channelBuilder: any = {
      on: jest.fn((_event: string, filter: { table: string }, cb: () => void) => {
        changeHandlers[filter.table] = cb;
        return channelBuilder;
      }),
      subscribe: jest.fn(() => channelBuilder),
    };

    mockGetSupabase.mockReturnValue({
      channel: jest.fn(() => channelBuilder),
      removeChannel: jest.fn(),
      auth: {
        onAuthStateChange: jest.fn(() => ({
          data: { subscription: { unsubscribe: jest.fn() } },
        })),
      },
    } as unknown as ReturnType<typeof getSupabase>);
  });

  it('updates unread badge in realtime on new report and clears it when marked seen', async () => {
    mockFetchFeed.mockResolvedValueOnce({
      userId: 'owner-1',
      isOwner: true,
      ownerNotices: [
        {
          id: 'report-1',
          kind: 'laporan',
          title: 'Laporan kerusakan: Keran bocor',
          content: 'Angga mengirim laporan.',
          created_at: '2026-12-17T10:00:00Z',
          route: '/owner-reports',
        },
      ],
      residentItems: [],
      latestTimestamp: Date.parse('2026-12-17T10:00:00Z'),
    });

    const view = await render(React.createElement(BadgeProbe));

    await waitFor(() => {
      expect(view.getByTestId('probe').props.children).toBe('1:report-1');
    });

    await act(async () => {
      await markNotificationsAsSeen('owner-1', Date.parse('2026-12-17T10:00:00Z'));
    });

    await waitFor(() => {
      expect(view.getByTestId('probe').props.children).toBe('0:report-1');
    });

    mockFetchFeed.mockResolvedValueOnce({
      userId: 'owner-1',
      isOwner: true,
      ownerNotices: [
        {
          id: 'payment-2',
          kind: 'pembayaran',
          title: 'Konfirmasi pembayaran',
          content: 'Angga mengirim bukti/konfirmasi.',
          created_at: '2026-12-17T12:00:00Z',
          route: '/owner-payments',
        },
        {
          id: 'report-1',
          kind: 'laporan',
          title: 'Laporan kerusakan: Keran bocor',
          content: 'Angga mengirim laporan.',
          created_at: '2026-12-17T10:00:00Z',
          route: '/owner-reports',
        },
      ],
      residentItems: [],
      latestTimestamp: Date.parse('2026-12-17T12:00:00Z'),
    });

    await act(async () => {
      changeHandlers.payment_confirmations?.();
    });

    await waitFor(() => {
      expect(view.getByTestId('probe').props.children).toBe('1:payment-2');
    });
  });
});
