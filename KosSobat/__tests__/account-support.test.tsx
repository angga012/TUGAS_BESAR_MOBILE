import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ChangePasswordScreen, HelpFaqScreen } from '../src/components/AccountSupportScreens';
import { getSupabase } from '../src/services/supabase';
import { useLocalizedAlert } from '../src/services/localization';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
    replace: jest.fn(),
  },
}));
jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('../src/services/localization', () => ({
  useLocalizedAlert: jest.fn(),
  useLanguage: () => ({ language: 'id' }),
  translateText: (text: string) => text,
}));

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;
const mockUseLocalizedAlert = useLocalizedAlert as jest.MockedFunction<typeof useLocalizedAlert>;

describe('account support screens', () => {
  const showAlert = jest.fn();
  const signInWithPassword = jest.fn();
  const updateUser = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseLocalizedAlert.mockReturnValue(showAlert);
    signInWithPassword.mockResolvedValue({ error: null });
    updateUser.mockResolvedValue({ error: null });
    mockGetSupabase.mockReturnValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: 'resident-1', email: 'resident@example.com', phone: null } },
          error: null,
        }),
        signInWithPassword,
        updateUser,
      },
    } as unknown as ReturnType<typeof getSupabase>);
  });

  it('validates and updates a password after verifying the current password', async () => {
    const view = await render(<ChangePasswordScreen />);

    await fireEvent.changeText(view.getByPlaceholderText('Masukkan kata sandi saat ini'), 'old-password');
    await fireEvent.changeText(view.getByPlaceholderText('Minimal 8 karakter'), 'new-password');
    await fireEvent.changeText(view.getByPlaceholderText('Ulangi kata sandi baru'), 'new-password');
    await fireEvent.press(view.getByText('Simpan Kata Sandi'));

    await waitFor(() => {
      expect(signInWithPassword).toHaveBeenCalledWith({
        email: 'resident@example.com',
        password: 'old-password',
      });
      expect(updateUser).toHaveBeenCalledWith({ password: 'new-password' });
      expect(showAlert).toHaveBeenCalledWith('Kata sandi berhasil diubah', expect.any(String));
    });
  });

  it('shows FAQ answers when questions are tapped', async () => {
    const view = await render(<HelpFaqScreen />);

    await fireEvent.press(view.getByText('Bagaimana cara melaporkan kerusakan?'));

    expect(view.getByText(/Pilih Lapor Kerusakan dari Beranda/)).toBeTruthy();
  });
});
