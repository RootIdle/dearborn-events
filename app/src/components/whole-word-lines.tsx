import { View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { ThemedText, type ThemedTextProps } from '@/components/themed-text';

/**
 * Splits a short label into at most `maxLines` lines at word boundaries, keeping "&" with the word
 * after it ("Sports & Recreation" → "Sports" / "& Recreation").
 * `lineChars` is a soft budget: words are packed onto a line while they fit it.
 */
export function wordLines(text: string, maxLines = 2, lineChars = 12): string[] {
  const words = text
    .trim()
    .split(/\s+/)
    .reduce<string[]>((acc, w) => {
      // "&" (or Arabic "و" written apart) never ends a line on its own, and "7:00 PM" stays together.
      if (acc.length && (/^(&|و)$/.test(acc[acc.length - 1]) || /^(AM|PM|ص|م)$/i.test(w))) acc[acc.length - 1] += ` ${w}`;
      else acc.push(w);
      return acc;
    }, []);
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (`${last} ${w}`.length <= lineChars || lines.length === maxLines)) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  return lines;
}

/**
 * Text that can never break inside a word: each line is rendered on its own and may only shrink
 * (down to `minimumFontScale`) to fit its width, never wrap. Use it in tight spaces like tiles.
 */
export function WholeWordLines({
  text,
  maxLines = 2,
  lineChars,
  style,
  containerStyle,
  themeColor,
}: {
  text: string;
  maxLines?: number;
  lineChars?: number;
  style?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  themeColor?: ThemedTextProps['themeColor'];
}) {
  return (
    <View style={[{ alignSelf: 'stretch' }, containerStyle]}>
      {wordLines(text, maxLines, lineChars).map((line, i) => (
        <ThemedText key={i} style={style} themeColor={themeColor} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {line}
        </ThemedText>
      ))}
    </View>
  );
}
