import { useTheme } from '@/lib/theme';

/** Light or dark: the phone's setting, unless the person chose one in Settings (lib/theme.tsx). */
export function useColorScheme(): 'light' | 'dark' {
  return useTheme().mode;
}
