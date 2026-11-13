/** The Circle's colors for the current light or dark mode (constants/theme.ts CircleTokens). */
import { CircleTokens } from '@/constants/theme';
import { useTheme } from '@/lib/theme';

export function useCircleColors() {
  const p = useTheme();
  return p.dark ? CircleTokens.dark : CircleTokens.light;
}
