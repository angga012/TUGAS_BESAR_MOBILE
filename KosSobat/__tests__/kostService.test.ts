import { getDashboardData, submitPaymentConfirmation } from '../src/services/kostService';
import { getSupabase } from '../src/services/supabase';

jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;

function query(result: unknown) {
  const builder: any = {};
  for (const method of ['select', 'eq', 'order', 'limit']) builder[method] = jest.fn(() => builder);
  builder.single = jest.fn().mockResolvedValue(result);
  builder.maybeSingle = jest.fn().mockResolvedValue(result);
  builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return builder;
}

function setupDashboard(options?: { profileError?: Error; invoice?: unknown; announcementError?: Error }) {
  const profileResult = {
    data: { id: 'resident-1', full_name: 'Dina', room: 'B12', boarding_house_name: 'Kos Melati' },
    error: options?.profileError ?? null,
  };
  const invoiceResult = {
    data: options && 'invoice' in options ? options.invoice : {
      id: 'invoice-1', period: 'November 2026', total: 950000,
      due_date: '2026-11-30', status: 'pending', description: 'Sewa kamar',
    },
    error: null,
  };
  const announcementsResult = {
    data: [{ id: 'notice-1', category: 'info', title: 'Jadwal bersih-bersih', content: 'Hari Sabtu', published_at: '2026-11-20T10:00:00Z', manager_note: null }],
    error: options?.announcementError ?? null,
  };

  const from = jest.fn((table: string) => {
    if (table === 'users') return query(profileResult);
    if (table === 'invoices') return query(invoiceResult);
    if (table === 'announcements') return query(announcementsResult);
    return query({ data: null, error: new Error(`Unexpected table ${table}`) });
  });
  mockGetSupabase.mockReturnValue({
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'resident-1' } }, error: null }) },
    from,
  } as unknown as ReturnType<typeof getSupabase>);
  return { from };
}

describe('kostService API and async flows', () => {
  beforeEach(() => jest.clearAllMocks());

  it('maps profile, invoice and announcements from Supabase', async () => {
    setupDashboard();

    const result = await getDashboardData();

    expect(result.penghuni).toMatchObject({ id: 'resident-1', nama: 'Dina', kamar: 'B12', namaKos: 'Kos Melati' });
    expect(result.tagihanTerkini).toMatchObject({ id: 'invoice-1', periode: 'November 2026', total: 950000, status: 'menunggu_verifikasi' });
    expect(result.pengumuman[0]).toMatchObject({ id: 'notice-1', judul: 'Jadwal bersih-bersih', konten: 'Hari Sabtu' });
  });

  it('returns explicit empty values when there is no invoice', async () => {
    setupDashboard({ invoice: null });

    const result = await getDashboardData();

    expect(result.tagihanTerkini).toMatchObject({ id: '-', periode: '-', total: 0, status: 'belum_bayar' });
  });

  it('rejects when there is no authenticated session', async () => {
    mockGetSupabase.mockReturnValue({
      auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }) },
      from: jest.fn(),
    } as unknown as ReturnType<typeof getSupabase>);

    await expect(getDashboardData()).rejects.toThrow('Silakan masuk');
  });

  it('propagates a failed Supabase query instead of showing fallback content', async () => {
    setupDashboard({ profileError: new Error('RLS denied') });

    await expect(getDashboardData()).rejects.toThrow('RLS denied');
  });

  it('submits a payment confirmation for the authenticated user', async () => {
    const insert = jest.fn().mockResolvedValue({ error: null });
    mockGetSupabase.mockReturnValue({
      auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'resident-1' } }, error: null }) },
      from: jest.fn(() => ({ insert })),
    } as unknown as ReturnType<typeof getSupabase>);

    await expect(submitPaymentConfirmation('invoice-1', 'transfer')).resolves.toMatchObject({ success: true });
    expect(insert).toHaveBeenCalledWith({ invoice_id: 'invoice-1', resident_id: 'resident-1', payment_method: 'transfer' });
  });
});
