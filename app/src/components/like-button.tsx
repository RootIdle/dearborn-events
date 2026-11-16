/**
 * Heart an event (a like) and see how many people did. Liking needs an account (guests go to sign in).
 * The heart pops on like; Reduce Motion skips the pop. `onImage` is for use on top of a photo.
 */
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/themed-text';
import { Swatch } from '@/constants/theme';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useLikes } from '@/lib/likes';
import { useTheme } from '@/lib/theme';

export const HEART = Swatch.heart;

/** `alwaysCount`: show the number even at 0 (next to Send to circle, where it reads as "how many liked this"). */
export function LikeButton({ eventId, count, size = 20, onImage = false, showCount = true, alwaysCount = false }: { eventId: string; count: number; size?: number; onImage?: boolean; showCount?: boolean; alwaysCount?: boolean }) {
  const p = useTheme();
  const { liked, countFor, toggleLike } = useLikes();
  const { user } = useAuth();
  const reduce = useReducedMotion();
  const on = liked.has(eventId);
  const n = countFor(eventId, count);
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  const press = () => {
    if (user && !on) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (!reduce) scale.set(withSequence(withTiming(1.3, { duration: 110 }), withSpring(1, { damping: 6, stiffness: 220 })));
    }
    toggleLike(eventId);
  };

  const color = onImage ? '#FFFFFF' : p.text;
  return (
    <Pressable
      onPress={press}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${on ? t('a11y.unlike') : t('a11y.like')}, ${t('cards.likes', { count: n })}`}
      style={({ pressed }) => [styles.btn, { opacity: pressed ? 0.7 : 1 }]}>
      <Animated.View style={anim}>
        <SymbolView name={on ? 'heart.fill' : 'heart'} tintColor={on ? HEART : color} size={size} />
      </Animated.View>
      {showCount && (n > 0 || alwaysCount) ? (
        <Text variant="smallStrong" style={{ color }} maxFontSizeMultiplier={1.3}>
          {n}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, minWidth: 44, justifyContent: 'center' },
});
