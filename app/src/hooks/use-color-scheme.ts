import { useColorScheme as useSystemColorScheme } from 'react-native';

/** Light or dark: the phone's setting, unless the person chose one in Profile (lib/appearance). */
export function useColorScheme(): 'light' | 'dark' {
  return useSystemColorScheme() === 'dark' ? 'dark' : 'light';
}
