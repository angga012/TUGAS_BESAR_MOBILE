import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';
import {
  formatLocalizedDate,
  LanguageProvider,
  translateText,
  useLanguage,
} from '../src/services/localization';

jest.mock('@react-native-async-storage/async-storage', () => {
  const values: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => values[key] ?? null),
      setItem: jest.fn(async (key: string, value: string) => { values[key] = value; }),
    },
  };
});

function LanguageControls() {
  const { language, changeLanguage } = useLanguage();

  return (
    <View>
      <Text testID="language">{language}</Text>
      <Pressable testID="select-english" onPress={() => void changeLanguage('en')}>
        <Text>English</Text>
      </Pressable>
    </View>
  );
}

describe('app localization', () => {
  it('translates known phrases and preserves user-provided text', () => {
    expect(translateText('Masuk', 'en')).toBe('Sign In');
    expect(translateText('Custom resident name', 'en')).toBe('Custom resident name');
  });

  it('formats dates using the selected language', () => {
    const date = new Date('2026-01-03T12:00:00Z');
    const options: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric', timeZone: 'UTC' };

    expect(formatLocalizedDate(date, 'id', options)).toContain('Januari');
    expect(formatLocalizedDate(date, 'en', options)).toContain('January');
  });

  it('persists the selected language across provider remounts', async () => {
    const firstRender = await render(
      <LanguageProvider>
        <LanguageControls />
      </LanguageProvider>,
    );

    await waitFor(() => expect(firstRender.getByTestId('language').props.children).toBe('id'));
    await fireEvent.press(firstRender.getByTestId('select-english'));
    await waitFor(() => expect(firstRender.getByTestId('language').props.children).toBe('en'));
    await firstRender.unmount();

    const secondRender = await render(
      <LanguageProvider>
        <LanguageControls />
      </LanguageProvider>,
    );

    await waitFor(() => expect(secondRender.getByTestId('language').props.children).toBe('en'));
  });
});
