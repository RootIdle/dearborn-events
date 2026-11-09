import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useLikes } from '@/lib/likes';

/**
 * Heart + live count. `light` is for use on top of photos.
 * Liking pops the heart (a quick swell and springy settle, like Instagram) together with a light tap
 * (lib/likes); unliking just switches back.
 */
export function LikeButton({ eventId, count, light = false, size = 24 }: { eventId: string; count: number; light?: boolean; size?: number }) {
  const theme = useTheme();
  const { liked, countFor, toggleLike } = useLikes();
  const { user } = useAuth();
  const on = liked.has(eventId);
  const n = countFor(eventId, count);
  const [scale] = useState(() => new Animated.Value(1));
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
  }, []);

  const press = () => {
    if (!user) return toggleLike(eventId); // opens sign-in
    if (!on && !reduceMotion) {
      scale.setValue(0.8);
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.32, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.spring(scale, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }),
      ]).start();
    }
    toggleLike(eventId);
  };

  return (
    <Pressable
      onPress={press}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={on ? t('a11y.unlike') : t('a11y.like')}
      style={({ pressed }) => [styles.btn, { transform: [{ scale: pressed ? 0.88 : 1 }] }]}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <SymbolView name={on ? 'heart.fill' : 'heart'} tintColor={on ? Brand.like : light ? '#fff' : theme.text} size={size} />
      </Animated.View>
      {n > 0 ? <ThemedText style={[styles.count, { color: light ? '#fff' : theme.text }]}>{n}</ThemedText> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  count: { fontSize: 15, lineHeight: 20, fontWeight: 600 },
});
