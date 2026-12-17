import { fireEvent, render } from '@testing-library/react-native';
import NotificationsScreen from '../src/app/notifications';
import { router } from 'expo-router';
import { useNotificationFeed } from '../src/hooks/useNotificationFeed';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    canGoBack: jest.fn(() => false),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));
jest.mock('../src/hooks/useNotificationFeed', () => ({ useNotificationFeed: jest.fn() }));
jest.mock('../src/services/localization', () => ({
  formatLocalizedDate: () => '17 Des 2026',
  translateText: (text: string) => text,
  useLanguage: () => ({ language: 'id' }),
}));

const mockUseNotificationFeed = useNotificationFeed as jest.MockedFunction<typeof useNotificationFeed>;

describe('NotificationsScreen report navigation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseNotificationFeed.mockReturnValue({
      isOwner: false,
      ownerNotices: [],
      residentItems: [{
        id: 'report-report-1-selesai',
        kind: 'laporan',
        category: 'laporan',
        title: 'Laporan kerusakan: Keran bocor',
        content: 'Kamar mandi\nStatus: Selesai',
        created_at: '2026-12-17T14:35:00Z',
        reportId: 'report-1',
        route: '/complaint',
      }],
      isLoading: false,
      error: null,
      unreadCount: 0,
      hasUnread: false,
      refresh: jest.fn(),
    });
  });

  it('opens the selected report detail instead of the general report form', async () => {
    const view = await render(<NotificationsScreen />);

    fireEvent.press(view.getByText('Laporan kerusakan: Keran bocor'));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/complaint',
      params: { reportId: 'report-1' },
    });
  });
});
