import { useColorScheme } from 'react-native';

export interface AppPalette {
  bg: string;
  card: string;
  cardElevated: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primaryText: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  inputBg: string;
}

const LIGHT_PALETTE: AppPalette = {
  bg: '#F4F6FA',
  card: '#FFFFFF',
  cardElevated: '#EEF2F8',
  border: '#E2E8F0',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  primary: '#2563EB',
  primarySoft: '#DBEAFE',
  primaryText: '#FFFFFF',
  success: '#059669',
  successSoft: '#D1FAE5',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  inputBg: '#F8FAFC',
};

const DARK_PALETTE: AppPalette = {
  bg: '#0B1120',
  card: '#131C31',
  cardElevated: '#1C2842',
  border: '#24324D',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#64748B',
  primary: '#3B82F6',
  primarySoft: '#1E3A8A',
  primaryText: '#FFFFFF',
  success: '#10B981',
  successSoft: '#064E3B',
  warning: '#F59E0B',
  warningSoft: '#78350F',
  danger: '#EF4444',
  dangerSoft: '#7F1D1D',
  inputBg: '#0F172A',
};

export function usePalette(): AppPalette {
  const scheme = useColorScheme();
  return scheme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}
