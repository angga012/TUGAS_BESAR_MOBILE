import { forwardRef, type ComponentRef, type ReactNode } from 'react';
import {
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  TouchableOpacity as NativeTouchableOpacity,
  type TouchableOpacityProps,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { translateText, useLanguage } from '../services/localization';

const POPPINS_FONTS: Record<string, string> = {
  '400': 'Poppins_400Regular',
  '500': 'Poppins_500Medium',
  '600': 'Poppins_600SemiBold',
  '700': 'Poppins_700Bold',
  '800': 'Poppins_800ExtraBold',
  '900': 'Poppins_900Black',
  bold: 'Poppins_700Bold',
  normal: 'Poppins_400Regular',
};

export function getPoppinsFontFamily(fontWeight?: TextStyle['fontWeight']) {
  return POPPINS_FONTS[String(fontWeight)] ?? POPPINS_FONTS['400'];
}

function translateChildren(children: ReactNode, language: 'id' | 'en'): ReactNode {
  if (typeof children === 'string') return translateText(children, language);
  if (Array.isArray(children)) return children.map((child) => translateChildren(child, language));
  return children;
}

export const Text = forwardRef<NativeText, TextProps>(function PoppinsText({ style, ...props }, ref) {
  const { language } = useLanguage();
  const fontFamily = getPoppinsFontFamily(StyleSheet.flatten(style)?.fontWeight);

  return (
    <NativeText
      {...props}
      ref={ref}
      accessibilityLabel={props.accessibilityLabel ? translateText(props.accessibilityLabel, language) : undefined}
      accessibilityHint={props.accessibilityHint ? translateText(props.accessibilityHint, language) : undefined}
      style={[style, { fontFamily }]}>
      {translateChildren(props.children, language)}
    </NativeText>
  );
});

export const TextInput = forwardRef<NativeTextInput, TextInputProps>(function PoppinsTextInput({ style, ...props }, ref) {
  const { language } = useLanguage();
  const fontFamily = getPoppinsFontFamily(StyleSheet.flatten(style)?.fontWeight);

  return (
    <NativeTextInput
      {...props}
      ref={ref}
      placeholder={props.placeholder ? translateText(props.placeholder, language) : undefined}
      accessibilityLabel={props.accessibilityLabel ? translateText(props.accessibilityLabel, language) : undefined}
      accessibilityHint={props.accessibilityHint ? translateText(props.accessibilityHint, language) : undefined}
      style={[style, { fontFamily }]}
    />
  );
});

export const TouchableOpacity = forwardRef<ComponentRef<typeof NativeTouchableOpacity>, TouchableOpacityProps>(
  function LocalizedTouchableOpacity({ accessibilityLabel, accessibilityHint, ...props }, ref) {
    const { language } = useLanguage();

    return (
      <NativeTouchableOpacity
        {...props}
        ref={ref}
        accessibilityLabel={accessibilityLabel ? translateText(accessibilityLabel, language) : undefined}
        accessibilityHint={accessibilityHint ? translateText(accessibilityHint, language) : undefined}
      />
    );
  },
);
