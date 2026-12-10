import { submitPaymentConfirmation } from '../src/services/kostService';
import { getSupabase } from '../src/services/supabase';
import { notifyAppEvent } from '../src/services/notification';
import { queuePaymentConfirmation } from '../src/services/offlineStorage';

jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('../src/services/notification', () => ({ notifyAppEvent: jest.fn() }));
jest.mock('../src/services/offlineStorage', () => ({
  isNetworkError: jest.fn((err: { message?: string }) => /network/i.test(err?.message ?? '')),
  queuePaymentConfirmation: jest.fn(),
}));

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;
const mockNotifyAppEvent = notifyAppEvent as jest.Mock;
const mockQueuePayment = queuePaymentConfirmation as jest.Mock;

describe('submitPaymentConfirmation with payment proof', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      blob: jest.fn().mockResolvedValue({ size: 2048, type: 'image/jpeg' }),
    }) as unknown as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('uploads payment proof image and stores proof_path on confirmation', async () => {
    const upload = jest.fn().mockResolvedValue({ error: null });
    const remove = jest.fn().mockResolvedValue({ error: null });
    const single = jest.fn().mockResolvedValue({ data: { id: 'conf-1' }, error: null });
    const select = jest.fn(() => ({ single }));
    const insert = jest.fn(() => ({ select }));

    mockGetSupabase.mockReturnValue({
      auth: { getSession: jest.fn().mockResolvedValue({ data: { session: { user: { id: 'res-1' } } }, error: null }) },
      storage: { from: jest.fn(() => ({ upload, remove })) },
      from: jest.fn(() => ({ insert })),
    } as unknown as ReturnType<typeof getSupabase>);

    const result = await submitPaymentConfirmation('inv-1', 'transfer_manual', {
      uri: 'file:///tmp/bukti.jpg',
      mimeType: 'image/jpeg',
    });

    expect(result).toMatchObject({ success: true, queued: false });
    expect(upload).toHaveBeenCalledWith(expect.stringMatching(/^res-1\/.*\.jpeg$/), expect.anything(), expect.objectContaining({ contentType: 'image/jpeg' }));
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      invoice_id: 'inv-1',
      resident_id: 'res-1',
      payment_method: 'transfer_manual',
      proof_path: expect.stringMatching(/^res-1\/.*\.jpeg$/),
    }));
    expect(mockNotifyAppEvent).toHaveBeenCalledWith('payment_confirmation', 'conf-1');
    expect(remove).not.toHaveBeenCalled();
  });

  it('cleans up uploaded proof if database insert fails', async () => {
    const upload = jest.fn().mockResolvedValue({ error: null });
    const remove = jest.fn().mockResolvedValue({ error: null });
    const single = jest.fn().mockResolvedValue({ data: null, error: new Error('RLS denied') });
    const select = jest.fn(() => ({ single }));
    const insert = jest.fn(() => ({ select }));

    mockGetSupabase.mockReturnValue({
      auth: { getSession: jest.fn().mockResolvedValue({ data: { session: { user: { id: 'res-1' } } }, error: null }) },
      storage: { from: jest.fn(() => ({ upload, remove })) },
      from: jest.fn(() => ({ insert })),
    } as unknown as ReturnType<typeof getSupabase>);

    await expect(
      submitPaymentConfirmation('inv-1', 'transfer_manual', { uri: 'file:///tmp/bukti.jpg', mimeType: 'image/png' }),
    ).rejects.toThrow('RLS denied');

    expect(remove).toHaveBeenCalledTimes(1);
    expect(mockQueuePayment).not.toHaveBeenCalled();
  });

  it('queues payment confirmation with proof metadata when offline', async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new Error('Network request failed')) as unknown as typeof fetch;

    mockGetSupabase.mockReturnValue({
      auth: { getSession: jest.fn().mockResolvedValue({ data: { session: { user: { id: 'res-1' } } }, error: null }) },
      storage: { from: jest.fn() },
      from: jest.fn(),
    } as unknown as ReturnType<typeof getSupabase>);

    const proof = { uri: 'file:///tmp/bukti.jpg', mimeType: 'image/jpeg' };
    const result = await submitPaymentConfirmation('inv-1', 'transfer_manual', proof);

    expect(result).toMatchObject({ success: true, queued: true });
    expect(mockQueuePayment).toHaveBeenCalledWith({
      invoice_id: 'inv-1',
      resident_id: 'res-1',
      payment_method: 'transfer_manual',
      proof,
    });
  });
});

