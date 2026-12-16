import '@/global.css';

import { Platform } from 'react-native';

// AKR Land palette from asset-tracker-web/src/styles/tokens.css.
const surface = '#ffffff';
const subtle = '#faf9f7';
const mutedSurface = '#f1f2f4';
const strongBorder = '#d4d6da';

export const PaperTheme = {
  screenBg: '#f7f7f8',
  topBarBg: surface,
  cardBg: surface,
  inputBg: mutedSurface,
  paperBg: surface,
  paperBorder: strongBorder,
  borderColor: '#e6e4e0',
  borderLight: mutedSurface,
  textPrimary: '#323337',
  textSecondary: '#55565b',
  textMuted: '#6c6d70',
  brandDark: '#2c2d31',
  // Pair the gold fill with dark labels; use accentColor on light surfaces.
  accentFill: '#d69426',
  onAccent: '#302512',
  accentColor: '#8a5a12',
  accentLight: '#fcf5e8',
  accentBorder: '#ead6b1',
  accentOnDark: '#efb94e',
  pillBg: subtle,
  pillBorder: strongBorder,
  success: '#13783c',
  successLight: '#dcfce7',
  successBorder: '#86dca3',
  warning: '#806018',
  warningLight: '#fcf5e4',
  warningBorder: '#f1e6c5',
  danger: '#b91c1c',
  dangerLight: '#fee2e2',
  dangerBorder: '#fca5a5',
  info: '#1d4ed8',
  infoLight: '#dbeafe',
  infoBorder: '#93bdfb',
  gridBorder: strongBorder,
  zebraBg: subtle,
  rowBg: surface,
  subTotalBg: mutedSurface,
  grandTotalBg: '#fcf5e8',
} as const;

const themeColors = {
  text: PaperTheme.textPrimary,
  background: PaperTheme.screenBg,
  backgroundElement: PaperTheme.cardBg,
  backgroundSelected: PaperTheme.accentLight,
  textSecondary: PaperTheme.textMuted,
  tint: PaperTheme.accentColor,
} as const;

export const Colors = { light: themeColors, dark: themeColors } as const;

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
