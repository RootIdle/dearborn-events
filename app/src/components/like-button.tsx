import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { useLikes } from '@/lib/likes';

/** Heart + live count. `light` is for use on top of photos. */
export function LikeButton({ eventId, count, light = false, size = 24 }: { eventId: string; count: number; light?: boolean; size?: number }) {
  const theme = useTheme();
  const { liked, countFor, toggleLike } = useLikes();
  const on = liked.has(eventId);
  const n = countFor(eventId, count);

  return (
    <Pressable
      onPress={() => toggleLike(eventId)}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={on ? t('a11y.unlike') : t('a11y.like')}
      style={({ pressed }) => [styles.btn, { transform: [{ scale: pressed ? 0.85 : 1 }] }]}>
      <SymbolView name={on ? 'heart.fill' : 'heart'} tintColor={on ? '#E0245E' : light ? '#fff' : theme.text} size={size} />
      {n > 0 ? <ThemedText style={[styles.count, { color: light ? '#fff' : theme.text }]}>{n}</ThemedText> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  count: { fontSize: 15, lineHeight: 20, fontWeight: 600 },
});
