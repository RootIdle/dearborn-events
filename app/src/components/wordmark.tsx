/**
 * "Explore Dearborn" in two tones: "Explore" bold in ink, "Dearborn" lighter in the logo's teal (the pin the car
 * drives in). The same on the opening screen and the Home header. Always in Roboto (it's the brand name, so it
 * stays in English in Arabic too).
 */
import { Text, type TextStyle } from 'react-native';

import { App } from '@/constants/app';

/** Light: the pin's teal (#0E4A5C) on cream or white. Dark: a lighter teal that reads on the near-black. */
export const WORDMARK = {
  light: { explore: '#12232B', dearborn: '#0E4A5C' },
  dark: { explore: '#FFFFFF', dearborn: '#5FB4CC' },
};

export function Wordmark({ size = 22, dark = false, style }: { size?: number; dark?: boolean; style?: TextStyle }) {
  const c = dark ? WORDMARK.dark : WORDMARK.light;
  const [first, ...rest] = App.name.split(' ');
  return (
    <Text
      accessibilityRole="header"
      accessibilityLabel={App.name}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
      maxFontSizeMultiplier={1.2}
      style={[{ fontSize: size, lineHeight: Math.round(size * 1.2), letterSpacing: -0.3 }, style]}>
      <Text style={{ fontFamily: 'Roboto_700Bold', color: c.explore }}>{first}</Text>
      <Text style={{ fontFamily: 'Roboto_400Regular', color: c.dearborn }}>{` ${rest.join(' ')}`}</Text>
    </Text>
  );
}
