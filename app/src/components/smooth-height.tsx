import { useRef, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/**
 * Grows or shrinks smoothly when its content changes size (a list of dates opening up), so whatever sits below
 * slides along instead of jumping. 300 ms, easing out; instant with Reduce Motion (Reanimated follows the
 * system setting). The first layout is never animated.
 */
export function SmoothHeight({ children }: { children: ReactNode }) {
  const height = useSharedValue(-1);
  const measured = useRef(false);

  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (!measured.current) {
      measured.current = true;
      height.value = h;
      return;
    }
    height.value = withTiming(h, { duration: 300, easing: Easing.out(Easing.cubic) });
  };

  const style = useAnimatedStyle(() => (height.value < 0 ? {} : { height: height.value }));

  return (
    <Reanimated.View style={[{ overflow: 'hidden' }, style]}>
      {/* Lays out at its natural height whatever the frame above is doing, so we can measure it. */}
      <View onLayout={onLayout}>{children}</View>
    </Reanimated.View>
  );
}
