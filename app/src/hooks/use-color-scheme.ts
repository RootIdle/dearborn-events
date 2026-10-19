/**
 * The app always uses the cream light theme, even when the phone is in Dark Mode.
 * The dark palette in constants/theme.ts is kept so it can be offered as an option later.
 */
export function useColorScheme(): 'light' | 'dark' {
  return 'light';
}
