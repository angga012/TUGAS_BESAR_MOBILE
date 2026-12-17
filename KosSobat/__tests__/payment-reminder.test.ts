import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import {
  findUnpaidResidentsForMonth,
  getCurrentMonthContext,
  notifyOwnerUnpaidResidentsOncePerDay,
  sendPaymentReminderToResident,
  sortInvoicesByLatestActivity,
} from '../src/services/paymentReminder';
import { getSupabase } from '../src/services/supabase';
import { notifyAppEvent } from '../src/services/notification';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
}));

jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('../src/services/notification', () => ({ notifyAppEvent: jest.fn() }));

const mockGetItem = AsyncStorage.getItem as jest.Mock;
const mockSetItem = AsyncStorage.setItem as jest.Mock;
const mockGetPermissions = Notifications.getPermissionsAsync as jest.Mock;
const mockScheduleNotification = Notifications.scheduleNotificationAsync as jest.Mock;
const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;
const mockNotifyAppEvent = notifyAppEvent as jest.Mock;

describe('paymentReminder service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sorts invoices by last update, then creation time', () => {
    const result = sortInvoicesByLatestActivity([
      { id: 'old', created_at: '2026-12-17T08:00:00Z', updated_at: '2026-12-17T08:00:00Z' },
      { id: 'new', created_at: '2026-12-17T10:00:00Z', updated_at: '2026-12-17T10:00:00Z' },
      { id: 'updated', created_at: '2026-12-17T07:00:00Z', updated_at: '2026-12-17T12:00:00Z' },
    ]);

    expect(result.map((invoice) => invoice.id)).toEqual(['updated', 'new', 'old']);
  });

  it('finds residents who have not paid in the current month and excludes paid or pending residents', () => {
    const now = new Date(2026, 11, 11); // 11 Desember 2026
    const residents = [
      { id: 'r1', full_name: 'Andi', room: '1', floor: '1' },
      { id: 'r2', full_name: 'Budi', room: '2', floor: '1' },
      { id: 'r3', full_name: 'Citra', room: '3', floor: '1' },
      { id: 'r4', full_name: 'Dewi', room: '4', floor: '1' },
    ];
    const invoices = [
      // r1 paid in Nov, no invoice in Dec -> belum_ditagih
      { id: 'inv-1', resident_id: 'r1', period: 'November 2026', total: 750000, due_date: '2026-11-15', status: 'paid' as const },
      // r2 unpaid in Dec -> belum_bayar
      { id: 'inv-2', resident_id: 'r2', period: 'Desember 2026', total: 800000, due_date: '2026-12-15', status: 'unpaid' as const },
      // r3 unpaid in DB but confirmation pending -> excluded
      { id: 'inv-3', resident_id: 'r3', period: 'Desember 2026', total: 800000, due_date: '2026-12-15', status: 'unpaid' as const },
      // r4 already paid in Dec -> excluded
      { id: 'inv-4', resident_id: 'r4', period: 'Desember 2026', total: 800000, due_date: '2026-12-15', status: 'paid' as const },
    ];

    const result = findUnpaidResidentsForMonth(residents, invoices, new Set(['inv-3']), now);

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ resident: { id: 'r1' }, status: 'belum_ditagih' });
    expect(result[1]).toMatchObject({ resident: { id: 'r2' }, status: 'belum_bayar', invoiceId: 'inv-2', total: 800000 });
  });

  it('schedules a local owner notification once per day when unpaid residents exist', async () => {
    const now = new Date(2026, 11, 11);
    const { monthKey, todayDate } = getCurrentMonthContext(now);
    const storageKey = `kossobat:owner-unpaid-reminder:${monthKey}:${todayDate}`;

    mockGetItem.mockResolvedValueOnce(null);
    mockGetPermissions.mockResolvedValueOnce({ status: 'granted' });
    mockScheduleNotification.mockResolvedValueOnce('notif-1');

    const reminders = [
      { resident: { id: 'r1', full_name: 'Andi', room: '1', floor: '1' }, status: 'belum_bayar' as const, total: 750000 },
    ];

    const sentFirst = await notifyOwnerUnpaidResidentsOncePerDay(reminders, now);
    expect(sentFirst).toBe(true);
    expect(mockScheduleNotification).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledWith(storageKey, expect.any(String));

    mockGetItem.mockResolvedValueOnce('2026-12-11T01:00:00.000Z');
    const sentSecond = await notifyOwnerUnpaidResidentsOncePerDay(reminders, now);
    expect(sentSecond).toBe(false);
    expect(mockScheduleNotification).toHaveBeenCalledTimes(1);
  });

  it('sends direct chat reminder and push trigger to unpaid resident', async () => {
    const insert = jest.fn().mockResolvedValue({ error: null });
    mockGetSupabase.mockReturnValue({
      from: jest.fn(() => ({ insert })),
    } as unknown as ReturnType<typeof getSupabase>);

    await sendPaymentReminderToResident(
      'owner-1',
      {
        resident: { id: 'r2', full_name: 'Budi', room: '2', floor: '1' },
        status: 'belum_bayar',
        invoiceId: 'inv-2',
        period: 'Desember 2026',
        total: 800000,
        dueDate: '2026-12-15',
      },
      'Desember 2026',
    );

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      sender_id: 'owner-1',
      recipient_id: 'r2',
      content: expect.stringContaining('Rp 800.000'),
    }));
    expect(mockNotifyAppEvent).toHaveBeenCalledWith('invoice_created', 'inv-2');
  });
});

