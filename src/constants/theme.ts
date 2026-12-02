/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const PaperTheme = {
  screenBg: '#F4F6F8',
  topBarBg: '#FFFFFF',
  cardBg: '#FFFFFF',
  inputBg: '#F1F3F5',
  paperBg: '#FFFFFF',
  paperBorder: '#D0D7DE',
  borderColor: '#E1E4E8',
  borderLight: '#F1F3F5',
  textPrimary: '#1F2328',
  textSecondary: '#57606A',
  textMuted: '#656D76',
  accentColor: '#0969DA',
  accentLight: '#EBF3FB',
  pillBg: '#F6F8FA',
  pillBorder: '#D0D7DE',
  success: '#1A7F37',
  successLight: '#E6F6EC',
  warning: '#9A6700',
  warningLight: '#FFF8C5',
  danger: '#CF222E',
  dangerLight: '#FFEBE9',
  gridBorder: '#CBD5E1',
  zebraBg: '#F8FAFC',
  rowBg: '#FFFFFF',
  subTotalBg: '#E2E8F0',
  grandTotalBg: '#F0F9FF',
} as const;

export const Colors = {
  light: {
    text: '#1F2328',
    background: '#F4F6F8',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#EBF3FB',
    textSecondary: '#656D76',
    tint: '#0969DA',
  },
  dark: {
    text: '#1F2328',
    background: '#F4F6F8',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#EBF3FB',
    textSecondary: '#656D76',
    tint: '#0969DA',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
