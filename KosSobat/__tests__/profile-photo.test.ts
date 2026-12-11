import { createProfilePhotoSignedUrl, uploadProfilePhoto } from '../src/services/profilePhoto';
import { getSupabase } from '../src/services/supabase';

jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;

describe('profile photo storage', () => {
  const originalFetch = globalThis.fetch;
  const upload = jest.fn();
  const createSignedUrl = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      blob: jest.fn().mockResolvedValue({ size: 2048, type: 'image/jpeg' }),
    }) as unknown as typeof fetch;
    mockGetSupabase.mockReturnValue({
      storage: { from: jest.fn(() => ({ upload, createSignedUrl })) },
    } as unknown as ReturnType<typeof getSupabase>);
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('uploads a private profile photo to the account-specific path', async () => {
    upload.mockResolvedValue({ error: null });

    await expect(uploadProfilePhoto('resident-1', {
      uri: 'file:///tmp/profile.jpg',
      mimeType: 'image/jpeg',
    })).resolves.toBe('resident-1/profile-photo');

    expect(upload).toHaveBeenCalledWith(
      'resident-1/profile-photo',
      expect.anything(),
      expect.objectContaining({ contentType: 'image/jpeg', upsert: true }),
    );
  });

  it('rejects oversized profile photos before uploading', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      blob: jest.fn().mockResolvedValue({ size: 5 * 1024 * 1024 + 1, type: 'image/jpeg' }),
    }) as unknown as typeof fetch;

    await expect(uploadProfilePhoto('resident-1', { uri: 'file:///tmp/profile.jpg' }))
      .rejects.toThrow('Ukuran foto profil maksimal 5 MB.');
    expect(upload).not.toHaveBeenCalled();
  });

  it('creates a signed URL for the private profile photo', async () => {
    createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://example.test/profile.jpg' }, error: null });

    await expect(createProfilePhotoSignedUrl('resident-1/profile-photo'))
      .resolves.toBe('https://example.test/profile.jpg');
    expect(createSignedUrl).toHaveBeenCalledWith('resident-1/profile-photo', 60 * 60);
  });
});
