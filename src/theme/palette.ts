export type ThemeMode = 'dark' | 'light' | 'system';

export interface NetScopePalette {
  mode: 'dark' | 'light';
  bg: string;
  bgElevated: string;
  surface: string;
  surfaceMuted: string;
  surfacePressed: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentStrong: string;
  accentText: string;
  // Red and amber strictly reserved for errors and warnings
  error: string;
  errorSoft: string;
  warning: string;
  warningSoft: string;
  chartRx: string;
  chartTx: string;
  chartGrid: string;
  monoBg: string;
  overlay: string;
}

export const DARK_PALETTE: NetScopePalette = {
  mode: 'dark',
  bg: '#08101E',
  bgElevated: '#0D1729',
  surface: '#111D33',
  surfaceMuted: '#16243F',
  surfacePressed: '#1C2E4F',
  border: '#1F3152',
  borderStrong: '#2D4672',
  textPrimary: '#EEF4FC',
  textSecondary: '#A8B8D0',
  textMuted: '#7C90B0',
  accent: '#14B8A6',
  accentSoft: 'rgba(20, 184, 166, 0.16)',
  accentStrong: '#2DD4BF',
  accentText: '#042F2E',
  error: '#EF4444',
  errorSoft: 'rgba(239, 68, 68, 0.16)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.16)',
  chartRx: '#14B8A6',
  chartTx: '#64A3D8',
  chartGrid: 'rgba(168, 184, 208, 0.12)',
  monoBg: '#0A1324',
  overlay: 'rgba(4, 9, 18, 0.78)',
};

export const LIGHT_PALETTE: NetScopePalette = {
  mode: 'light',
  bg: '#F2F6FA',
  bgElevated: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceMuted: '#E7EEF6',
  surfacePressed: '#DBE6F2',
  border: '#CFDCE9',
  borderStrong: '#A9BDD2',
  textPrimary: '#0B1628',
  textSecondary: '#354965',
  textMuted: '#586E8C',
  accent: '#0D9488',
  accentSoft: 'rgba(13, 148, 136, 0.12)',
  accentStrong: '#0F766E',
  accentText: '#FFFFFF',
  error: '#DC2626',
  errorSoft: 'rgba(220, 38, 38, 0.11)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.12)',
  chartRx: '#0D9488',
  chartTx: '#1E5A8A',
  chartGrid: 'rgba(11, 22, 40, 0.10)',
  monoBg: '#ECF2F8',
  overlay: 'rgba(11, 22, 40, 0.58)',
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const RADIUS = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 18,
  pill: 999,
} as const;

export const TOUCH_TARGET = 48;
export const MONO_FONT = 'monospace';
